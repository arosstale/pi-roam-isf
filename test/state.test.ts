// Reading the factory's state from its own databases: what the queue and the ledger hold, and a database that cannot
// be read reported as a problem rather than drawn as an empty factory.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, it } from "node:test";
import { ledgerPath, queuePath, readState } from "../state.ts";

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
	assert.deepEqual(state.problems, []);
	assert.equal(state.queue?.total, 3);
	assert.deepEqual(state.queue?.byStatus, { awaiting_approval: 2, failed: 1 });
	assert.deepEqual(
		state.queue?.awaiting.map((item) => item.title),
		["Write tests", "Add a README"],
	);
	assert.equal(state.queue?.awaiting[0]?.lane, "docs");
	assert.equal(state.queue?.awaiting[0]?.source, "findings");
	assert.equal(state.ledger?.total, 2);
	assert.equal(state.ledger?.shipped, 1);
	assert.equal(state.ledger?.costUsd, 0.75);
	assert.equal(state.ledger?.lastAt, 2000);
	assert.equal(state.ledger?.byOutcome.deployed, 1);
	assert.equal(state.ledger?.byOutcome.failed, 1);
});

it("reports a missing database as a problem, never as an empty factory", () => {
	const missing = join(tmpdir(), "isf-no-such-database");
	const state = readState({ env: { ADW_QUEUE_DB: missing, ADW_LEDGER_DB: `${missing}.ledger` } });
	assert.equal(state.queue, null);
	assert.equal(state.ledger, null);
	assert.equal(state.problems.length, 2);
	assert.match(state.problems[0] ?? "", /^queue: .* does not exist$/);
	assert.match(state.problems[1] ?? "", /^ledger: .* does not exist$/);
});

it("reports a database it cannot read, with the queue or ledger named", () => {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	const broken = join(dir, "broken.db");
	writeFileSync(broken, "this is not a database");
	const state = readState({ env: { ADW_QUEUE_DB: broken, ADW_LEDGER_DB: broken } });
	assert.equal(state.queue, null);
	assert.equal(state.ledger, null);
	assert.equal(state.problems.length, 2);
	assert.match(state.problems[0] ?? "", /^queue: /);
	assert.match(state.problems[1] ?? "", /^ledger: /);
});

it("reads the database paths from the environment, else ~/.dpi", () => {
	assert.equal(queuePath({ ADW_QUEUE_DB: "/somewhere/queue.db" }), "/somewhere/queue.db");
	assert.equal(ledgerPath({ ADW_LEDGER_DB: "/somewhere/ledger.db" }), "/somewhere/ledger.db");
	assert.match(queuePath({}), /[\\/]\.dpi[\\/]adw_queue\.db$/);
	assert.match(ledgerPath({}), /[\\/]\.dpi[\\/]adw_ledger\.db$/);
});
