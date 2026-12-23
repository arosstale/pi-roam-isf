// Reading the factories' state from their own databases: what the queue and the ledger hold, a database that cannot
// be read reported as a problem rather than drawn as an empty factory, and where each factory's name and databases
// come from (`tsf.config.yaml`, `ISF_FACTORIES`).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, it } from "node:test";
import { configValue, factories, factoryAt, ledgerPath, queuePath, readState } from "../state.ts";

let dir: string | undefined;
afterEach(() => {
	if (dir !== undefined) {
		rmSync(dir, { recursive: true, force: true });
		dir = undefined;
	}
});

/** A queue and a ledger as the factory stores them: the columns the state reads. */
function fixture(): { queue: string; ledger: string } {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const queue = join(dir, "queue.db");
	const ledger = join(dir, "ledger.db");
	const q = new DatabaseSync(queue);
	q.exec(
		"create table work_items (id integer primary key, status text, title text, lane text, source text, updated_at real)",
	);
	q.exec("insert into work_items values (1, 'awaiting_approval', 'Add a README', 'docs', 'findings', 100)");
	q.exec("insert into work_items values (2, 'failed', 'Fix a bug', 'code', 'findings', 101)");
	q.exec("insert into work_items values (3, 'awaiting_approval', 'Write tests', 'docs', 'findings', 102)");
	q.exec("insert into work_items values (4, 'running', 'Ship it', 'code', 'manual', 103)");
	q.close();
	const l = new DatabaseSync(ledger);
	l.exec("create table runs (id integer primary key, outcome text, shipped integer, cost_usd real, at real)");
	l.exec("insert into runs values (1, 'failed', 0, 0.25, 1000)");
	l.exec("insert into runs values (2, 'deployed', 1, 0.5, 2000)");
	l.close();
	return { queue, ledger };
}

it("reads the queue and the ledger from the factory's databases", () => {
	const { queue, ledger } = fixture();
	const state = readState({ env: { ADW_QUEUE_DB: queue, ADW_LEDGER_DB: ledger }, now: () => 42 });
	assert.equal(state.readAt, 42);
	assert.equal(state.factories.length, 1);
	const factory = state.factories[0];
	assert.ok(factory !== undefined);
	assert.equal(factory.name, "default");
	assert.equal(factory.root, null);
	assert.deepEqual(factory.problems, []);
	assert.equal(factory.queue?.total, 4);
	assert.deepEqual(factory.queue?.byStatus, { awaiting_approval: 2, failed: 1, running: 1 });
	assert.deepEqual(
		factory.queue?.awaiting.map((item) => item.title),
		["Write tests", "Add a README"],
	);
	assert.equal(factory.queue?.awaiting[0]?.lane, "docs");
	assert.equal(factory.queue?.awaiting[0]?.source, "findings");
	assert.deepEqual(factory.queue?.running, [{ id: 4, title: "Ship it", lane: "code", source: "manual" }]);
	assert.equal(factory.ledger?.total, 2);
	assert.equal(factory.ledger?.shipped, 1);
	assert.equal(factory.ledger?.costUsd, 0.75);
	assert.equal(factory.ledger?.lastAt, 2000);
	assert.equal(factory.ledger?.lastOutcome, "deployed");
	assert.equal(factory.ledger?.byOutcome.deployed, 1);
	assert.equal(factory.ledger?.byOutcome.failed, 1);
});

it("reports a missing database as a problem, never as an empty factory", () => {
	const missing = join(tmpdir(), "isf-no-such-database");
	const state = readState({ env: { ADW_QUEUE_DB: missing, ADW_LEDGER_DB: `${missing}.ledger` } });
	const factory = state.factories[0];
	assert.ok(factory !== undefined);
	assert.equal(factory.queue, null);
	assert.equal(factory.ledger, null);
	assert.equal(factory.problems.length, 2);
	assert.match(factory.problems[0] ?? "", /^queue: .* does not exist$/);
	assert.match(factory.problems[1] ?? "", /^ledger: .* does not exist$/);
});

it("reports a database it cannot read, with the queue or ledger named", () => {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const broken = join(dir, "broken.db");
	writeFileSync(broken, "this is not a database");
	const state = readState({ env: { ADW_QUEUE_DB: broken, ADW_LEDGER_DB: broken } });
	const factory = state.factories[0];
	assert.ok(factory !== undefined);
	assert.equal(factory.queue, null);
	assert.equal(factory.ledger, null);
	assert.equal(factory.problems.length, 2);
	assert.match(factory.problems[0] ?? "", /^queue: /);
	assert.match(factory.problems[1] ?? "", /^ledger: /);
});

it("reads the database paths from the environment, else ~/.dpi", () => {
	assert.equal(queuePath({ ADW_QUEUE_DB: "/somewhere/queue.db" }), "/somewhere/queue.db");
	assert.equal(ledgerPath({ ADW_LEDGER_DB: "/somewhere/ledger.db" }), "/somewhere/ledger.db");
	assert.match(queuePath({}), /[\\/]\.dpi[\\/]adw_queue\.db$/);
	assert.match(ledgerPath({}), /[\\/]\.dpi[\\/]adw_ledger\.db$/);
});

it("names a factory and its databases from its tsf.config.yaml", () => {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	writeFileSync(
		join(dir, "tsf.config.yaml"),
		[
			"# a mounted factory",
			"name: tac",
			"model_tier: standard",
			"nested:",
			"  queue_db: ./not-this.db",
			'queue_db: "./.tsf/queue.db"',
			"ledger: './.tsf/ledger.db'",
		].join("\n"),
	);
	const factory = factoryAt(dir, {});
	assert.equal(factory.name, "tac");
	assert.equal(factory.root, dir);
	assert.equal(factory.queue, join(dir, ".tsf", "queue.db"));
	assert.equal(factory.ledger, join(dir, ".tsf", "ledger.db"));
});

it("names a factory without a config by its folder, and reads the environment's databases for it", () => {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const folder = join(dir, "some-factory");
	writeFileSync(join(dir, "unrelated.txt"), "no config here");
	const factory = factoryAt(folder, { ADW_QUEUE_DB: "/env/queue.db", ADW_LEDGER_DB: "/env/ledger.db" });
	assert.equal(factory.name, "some-factory");
	assert.equal(factory.root, folder);
	assert.equal(factory.queue, "/env/queue.db");
	assert.equal(factory.ledger, "/env/ledger.db");
});

it("lists the factories from ISF_FACTORIES, else the default factory with no root", () => {
	const none = factories({ ADW_QUEUE_DB: "/env/queue.db", ADW_LEDGER_DB: "/env/ledger.db" });
	assert.deepEqual(none, [{ name: "default", root: null, queue: "/env/queue.db", ledger: "/env/ledger.db" }]);

	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const one = join(dir, "one");
	const two = join(dir, "two");
	const listed = factories({ ISF_FACTORIES: `${one}${delimiter}${two}` });
	assert.deepEqual(
		listed.map((factory) => [factory.name, factory.root]),
		[
			["one", one],
			["two", two],
		],
	);
});

it("reads one factory per ISF_FACTORIES entry, each from its own databases", () => {
	const { queue, ledger } = fixture();
	const root = join(dir as string, "mounted");
	mkdirSync(root);
	// A mounted factory whose config points at the fixture's databases, relative to its own folder.
	writeFileSync(join(root, "tsf.config.yaml"), "name: mounted\nqueue_db: ../queue.db\nledger: ../ledger.db\n");
	const state = readState({ env: { ISF_FACTORIES: root } });
	assert.equal(state.factories.length, 1);
	const factory = state.factories[0];
	assert.ok(factory !== undefined);
	assert.equal(factory.name, "mounted");
	assert.equal(factory.root, root);
	assert.equal(factory.queue?.path, queue);
	assert.equal(factory.queue?.total, 4);
	assert.equal(factory.ledger?.path, ledger);
	assert.equal(factory.ledger?.total, 2);
	assert.deepEqual(factory.problems, []);
});

it("reads a nested setting of a config, and a quoted scalar", () => {
	const text = ["name: tac", "trigger:", "  enabled: true", "  every_minutes: 5", 'model: ""'].join("\n");
	assert.equal(configValue(text, "trigger.enabled"), "true");
	assert.equal(configValue(text, "trigger.every_minutes"), "5");
	assert.equal(configValue(text, "name"), "tac");
	assert.equal(configValue(text, "model"), "");
	assert.equal(configValue(text, "trigger.missing"), undefined);
});

/** A factory root with a config, a queue database that records usage and the breaker, and a policy. */
function loopFixture(policy: unknown): string {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const root = join(dir, "factory");
	mkdirSync(join(root, ".tsf"), { recursive: true });
	writeFileSync(
		join(root, "tsf.config.yaml"),
		[
			"name: tac",
			"trigger:",
			"  enabled: true",
			"  every_minutes: 5",
			"auto_deploy:",
			"  enabled: true",
			"  max_per_day: 2",
			"queue_db: ./.tsf/queue.db",
			"ledger: ./.tsf/ledger.db",
		].join("\n"),
	);
	const q = new DatabaseSync(join(root, ".tsf", "queue.db"));
	q.exec(
		"create table work_items (id integer primary key, status text, title text, lane text, source text, updated_at real)",
	);
	q.exec("create table tool_usage (name text primary key, count integer, first_used real, last_used real)");
	q.exec("insert into tool_usage values ('trigger', 7, 500, 1000)");
	q.exec(
		"create table breaker_state (id integer primary key check (id = 1), signature text, count integer, updated_at real)",
	);
	q.exec("insert into breaker_state values (1, 'authentication', 3, 1500)");
	q.close();
	const l = new DatabaseSync(join(root, ".tsf", "ledger.db"));
	l.exec("create table runs (id integer primary key, outcome text, shipped integer, cost_usd real, at real)");
	l.close();
	writeFileSync(join(root, "policy.json"), JSON.stringify(policy));
	return root;
}

it("reads the near loop and the out-of-loop switch and contract", () => {
	const root = loopFixture({
		version: 1,
		out_of_loop: {
			may: ["run_tests", "build"],
			may_not: ["deploy", "merge"],
			requires_human: ["deploy"],
			recovery: "stop and escalate",
			max_unattended_minutes: 60,
		},
	});
	const state = readState({ env: { ISF_FACTORIES: root } });
	const factory = state.factories[0];
	assert.ok(factory !== undefined);
	assert.equal(factory.name, "tac");
	assert.deepEqual(factory.nearLoop, {
		enabled: true,
		everyMinutes: 5,
		lastPassAt: 1000,
		passes: 7,
		breaker: { tripped: true, count: 3, signature: "authentication" },
	});
	assert.deepEqual(factory.outOfLoop, {
		autoDeploy: true,
		maxPerDay: 2,
		policy: {
			may: ["run_tests", "build"],
			mayNot: ["deploy", "merge"],
			requiresHuman: ["deploy"],
			maxUnattendedMinutes: 60,
		},
	});
	assert.deepEqual(factory.problems, []);
});

it("reads the breaker's threshold from ADW_BREAKER_THRESHOLD, and a policy's absence as no policy", () => {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const root = join(dir, "factory");
	mkdirSync(root);
	writeFileSync(join(root, "tsf.config.yaml"), "name: tac\nqueue_db: ./.tsf/queue.db\nledger: ./.tsf/ledger.db\n");
	const q = new DatabaseSync(join(root, "queue.db"));
	q.exec("create table tool_usage (name text primary key, count integer, first_used real, last_used real)");
	q.exec("insert into tool_usage values ('trigger', 7, 500, 1000)");
	q.exec(
		"create table breaker_state (id integer primary key check (id = 1), signature text, count integer, updated_at real)",
	);
	q.exec("insert into breaker_state values (1, 'provider', 2, 1500)");
	q.close();
	writeFileSync(join(root, "tsf.config.yaml"), "name: tac\nqueue_db: ./queue.db\nledger: ./ledger.db\n");
	const under = readState({ env: { ISF_FACTORIES: root, ADW_BREAKER_THRESHOLD: "5" } }).factories[0];
	assert.equal(under?.nearLoop.breaker?.tripped, false);
	assert.equal(under?.nearLoop.enabled, null);
	assert.deepEqual(under?.outOfLoop, { autoDeploy: null, maxPerDay: null, policy: null });
});

it("names a policy that is no JSON as a problem", () => {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const root = join(dir, "factory");
	mkdirSync(root);
	writeFileSync(join(root, "tsf.config.yaml"), "name: tac\nqueue_db: ./queue.db\nledger: ./ledger.db\n");
	writeFileSync(join(root, "policy.json"), "{ not json");
	const factory = readState({ env: { ISF_FACTORIES: root } }).factories[0];
	assert.equal(factory?.outOfLoop.policy, null);
	assert.ok(factory?.problems.some((problem) => problem.startsWith("policy: ")));
});
