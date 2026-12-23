// Reading the factories' state from their own files and databases: read-only, and by the stored layout alone (no
// factory code imported). A database that cannot be read is reported, never shown as an empty one.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { FactoryState, LedgerState, NearLoop, OutOfLoop, QueueState, State, WorkItem } from "./contract.ts";

/** How many items awaiting approval the state carries. */
const AWAITING_MAX = 5;

/** The queue database: `ADW_QUEUE_DB`, else `~/.dpi/adw_queue.db`. */
export function queuePath(env: NodeJS.ProcessEnv = process.env): string {
	return env.ADW_QUEUE_DB || join(homedir(), ".dpi", "adw_queue.db");
}

/** The ledger database: `ADW_LEDGER_DB`, else `~/.dpi/adw_ledger.db`. */
export function ledgerPath(env: NodeJS.ProcessEnv = process.env): string {
	return env.ADW_LEDGER_DB || join(homedir(), ".dpi", "adw_ledger.db");
}

/** One factory the plugin knows about: its name, its code root (none for the default factory), and its databases. */
export type FactoryRef = {
	readonly name: string;
	readonly root: string | null;
	readonly queue: string;
	readonly ledger: string;
};

/** A `tsf.config.yaml` as far as the state reads it: its plain scalars, nested or not, never a YAML library. */
function plainScalar(text: string): string {
	let value = text.trim();
	const comment = value.search(/\s#/);
	if (comment >= 0) value = value.slice(0, comment).trim();
	const quote = value[0];
	if ((quote === '"' || quote === "'") && value.length > 1 && value.endsWith(quote)) value = value.slice(1, -1);
	return value;
}

/** The text's top-level keys as an object, blocks by their indent (enough of YAML for a config's settings). */
function configTree(text: string): Record<string, unknown> {
	const root: Record<string, unknown> = {};
	const stack: { indent: number; node: Record<string, unknown> }[] = [{ indent: -1, node: root }];
	for (const raw of text.split(/\r?\n/)) {
		const trimmed = raw.trim();
		if (trimmed.length === 0 || trimmed.startsWith("#")) continue;
		const match = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/.exec(trimmed);
		if (match === null) continue;
		const name = match[1] ?? "";
		const rest = (match[2] ?? "").trim();
		const indent = raw.length - raw.trimStart().length;
		while (stack.length > 1 && indent <= (stack[stack.length - 1]?.indent ?? -1)) stack.pop();
		const parent = stack[stack.length - 1]?.node ?? root;
		if (rest.length === 0 || rest.startsWith("#")) {
			const child: Record<string, unknown> = {};
			parent[name] = child;
			stack.push({ indent, node: child });
		} else {
			parent[name] = plainScalar(rest);
		}
	}
	return root;
}

/** A setting of a `tsf.config.yaml` text: `name`, or nested as `trigger.enabled`. */
export function configValue(text: string, key: string): string | undefined {
	let node: unknown = configTree(text);
	for (const part of key.split(".")) {
		if (typeof node !== "object" || node === null) return undefined;
		node = (node as Record<string, unknown>)[part];
	}
	return typeof node === "string" ? node : undefined;
}

/** A setting read as a boolean; `null` when the config does not say or says something else. */
function boolOf(value: string | undefined): boolean | null {
	if (value === undefined) return null;
	const word = value.trim().toLowerCase();
	if (word === "true" || word === "yes" || word === "on" || word === "1") return true;
	if (word === "false" || word === "no" || word === "off" || word === "0") return false;
	return null;
}

/** A setting read as a number; `null` when it is not one. */
function numberOf(value: string | undefined): number | null {
	if (value === undefined) return null;
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
}

/** A path a config names: relative to the config's own folder (the factory's own), `~` from home, absolute as is. */
function resolveFrom(configFile: string, value: string): string {
	if (value === "~") return homedir();
	if (value.startsWith("~/") || value.startsWith("~\\")) return join(homedir(), value.slice(2));
	if (isAbsolute(value)) return value;
	return join(dirname(configFile), value);
}

/** The `tsf.config.yaml` at `root`, or `""` when there is none. */
function configText(root: string | null): string {
	if (root === null) return "";
	try {
		return readFileSync(join(root, "tsf.config.yaml"), "utf8");
	} catch {
		return "";
	}
}

/** The factory at `root`: `tsf.config.yaml` names it and its databases (relative to the file, the factory's own);
 * whatever it does not name is the environment's, else `~/.dpi`'s. */
export function factoryAt(root: string, env: NodeJS.ProcessEnv = process.env): FactoryRef {
	const config = join(root, "tsf.config.yaml");
	const text = configText(root);
	const queue = configValue(text, "queue_db");
	const ledger = configValue(text, "ledger");
	return {
		name: configValue(text, "name") ?? basename(root),
		root,
		queue: queue === undefined ? queuePath(env) : resolveFrom(config, queue),
		ledger: ledger === undefined ? ledgerPath(env) : resolveFrom(config, ledger),
	};
}

/** The factories: `ISF_FACTORIES` (its folders, by the platform's path delimiter) else the default factory, whose root
 * is unknown and so can be read but never decided on. */
export function factories(env: NodeJS.ProcessEnv = process.env): FactoryRef[] {
	const roots = (env.ISF_FACTORIES ?? "")
		.split(delimiter)
		.map((root) => root.trim())
		.filter((root) => root.length > 0);
	if (roots.length === 0) return [{ name: "default", root: null, queue: queuePath(env), ledger: ledgerPath(env) }];
	return roots.map((root) => factoryAt(root, env));
}

/** One line from an error: what went wrong, and nothing else. */
function why(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** `path` read read-only, its work done before it is closed; a failure is the problem, not a throw. */
function read(path: string, what: string, problems: string[], work: (db: DatabaseSync) => void): boolean {
	if (!existsSync(path)) {
		problems.push(`${what}: ${path} does not exist`);
		return false;
	}
	let db: DatabaseSync | undefined;
	try {
		db = new DatabaseSync(path, { readOnly: true });
		work(db);
		return true;
	} catch (error) {
		problems.push(`${what}: ${why(error)}`);
		return false;
	} finally {
		try {
			db?.close();
		} catch {
			// A close that failed changes nothing that was read.
		}
	}
}

/** The queue database opened read-only, or `null`: for the reads that report no problems of their own (the queue's
 * read is the one that says the database is missing). */
function opened(path: string): DatabaseSync | null {
	try {
		return new DatabaseSync(path, { readOnly: true });
	} catch {
		return null;
	}
}

/** The queue's state: its items by status, and the ones awaiting approval, newest first. */
export function readQueue(path: string, problems: string[]): QueueState | null {
	let queue: QueueState | null = null;
	read(path, "queue", problems, (db) => {
		const byStatus: Record<string, number> = {};
		const statuses = db.prepare("select status, count(*) as n from work_items group by status").all();
		for (const row of statuses as readonly Record<string, unknown>[]) {
			byStatus[String(row.status)] = Number(row.n);
		}
		const total = Number((db.prepare("select count(*) as n from work_items").get() as Record<string, unknown>).n);
		const itemOf = (row: Record<string, unknown>): WorkItem => ({
			id: Number(row.id),
			title: String(row.title ?? ""),
			lane: String(row.lane ?? ""),
			source: String(row.source ?? ""),
		});
		const listed = (status: string): WorkItem[] =>
			(
				db
					.prepare(
						"select id, title, lane, source from work_items where status = ? order by updated_at desc limit ?",
					)
					.all(status, AWAITING_MAX) as readonly Record<string, unknown>[]
			).map(itemOf);
		queue = { path, total, byStatus, awaiting: listed("awaiting_approval"), running: listed("running") };
	});
	return queue;
}

/** The ledger's state: its runs by outcome, how many shipped, what they cost, and when the last ended. */
export function readLedger(path: string, problems: string[]): LedgerState | null {
	let ledger: LedgerState | null = null;
	read(path, "ledger", problems, (db) => {
		const byOutcome: Record<string, number> = {};
		const outcomes = db.prepare("select outcome, count(*) as n from runs group by outcome").all();
		for (const row of outcomes as readonly Record<string, unknown>[]) {
			byOutcome[String(row.outcome)] = Number(row.n);
		}
		const totals = db
			.prepare(
				"select count(*) as n, coalesce(sum(case when shipped = 1 then 1 else 0 end), 0) as shipped, coalesce(sum(cost_usd), 0) as cost, max(at) as last from runs",
			)
			.get() as Record<string, unknown>;
		const lastRow = db.prepare("select outcome from runs order by at desc limit 1").get() as
			| Record<string, unknown>
			| undefined;
		ledger = {
			path,
			total: Number(totals.n),
			shipped: Number(totals.shipped),
			byOutcome,
			costUsd: Number(totals.cost),
			lastAt: totals.last === null || totals.last === undefined ? null : Number(totals.last),
			lastOutcome: lastRow === undefined ? null : String(lastRow.outcome ?? ""),
		};
	});
	return ledger;
}

/** The breaker's threshold: `ADW_BREAKER_THRESHOLD`, else 3, as the breaker itself reads it. */
function breakerThreshold(env: NodeJS.ProcessEnv): number {
	const number = Number(env.ADW_BREAKER_THRESHOLD ?? 3);
	return Number.isFinite(number) && number >= 1 ? Math.max(1, Math.trunc(number)) : 3;
}

/** The near loop: `trigger.enabled` and `trigger.every_minutes` from the config, and the queue's own record of the
 * trigger's last pass and the outage breaker's state. A table an older factory's queue lacks is simply not recorded. */
export function readNearLoop(factory: FactoryRef, config: string, env: NodeJS.ProcessEnv = process.env): NearLoop {
	let passes: number | null = null;
	let lastPassAt: number | null = null;
	let breaker: NearLoop["breaker"] = null;
	const db = opened(factory.queue);
	if (db !== null) {
		try {
			const usage = db.prepare("select count, last_used from tool_usage where name = 'trigger'").get() as
				| Record<string, unknown>
				| undefined;
			if (usage !== undefined) {
				passes = Number(usage.count);
				lastPassAt = Number(usage.last_used);
			}
		} catch {
			// No usage table: nothing was recorded.
		}
		try {
			const row = db.prepare("select signature, count from breaker_state where id = 1").get() as
				| Record<string, unknown>
				| undefined;
			if (row !== undefined) {
				const signature = row.signature === null || row.signature === undefined ? null : String(row.signature);
				const count = Number(row.count ?? 0);
				breaker = { tripped: signature !== null && count >= breakerThreshold(env), count, signature };
			}
		} catch {
			// No breaker table: the breaker never recorded anything.
		}
		try {
			db.close();
		} catch {
			// A close that failed changes nothing that was read.
		}
	}
	return {
		enabled: boolOf(configValue(config, "trigger.enabled")),
		everyMinutes: numberOf(configValue(config, "trigger.every_minutes")),
		lastPassAt,
		passes,
		breaker,
	};
}

/** The policy's `out_of_loop` contract: `ADW_POLICY_FILE`, else `<root>/policy.json`; `null` when there is no policy
 * at all, which the factory's own gate reads as permitting nothing unattended. */
function readPolicy(factory: FactoryRef, env: NodeJS.ProcessEnv, problems: string[]): OutOfLoop["policy"] {
	const path = env.ADW_POLICY_FILE || (factory.root === null ? undefined : join(factory.root, "policy.json"));
	if (path === undefined) return null;
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		return null;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		problems.push(`policy: ${path} is not JSON`);
		return null;
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		problems.push(`policy: ${path} is not an object`);
		return null;
	}
	const raw = (parsed as { out_of_loop?: unknown }).out_of_loop;
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
	const contract = raw as Record<string, unknown>;
	const names = (value: unknown): string[] => (Array.isArray(value) ? value.map((each) => String(each)) : []);
	return {
		may: names(contract.may),
		mayNot: names(contract.may_not),
		requiresHuman: names(contract.requires_human),
		maxUnattendedMinutes:
			typeof contract.max_unattended_minutes === "number" ? contract.max_unattended_minutes : null,
	};
}

/** Out of the loop: the auto-deploy switch from the config and the policy's contract. */
export function readOutOfLoop(
	factory: FactoryRef,
	config: string,
	env: NodeJS.ProcessEnv = process.env,
	problems: string[] = [],
): OutOfLoop {
	return {
		autoDeploy: boolOf(configValue(config, "auto_deploy.enabled")),
		maxPerDay: numberOf(configValue(config, "auto_deploy.max_per_day")),
		policy: readPolicy(factory, env, problems),
	};
}

/** One factory, as one read of its databases and files saw it. */
export function readFactory(factory: FactoryRef, env: NodeJS.ProcessEnv = process.env): FactoryState {
	const problems: string[] = [];
	const config = configText(factory.root);
	return {
		name: factory.name,
		root: factory.root,
		queue: readQueue(factory.queue, problems),
		ledger: readLedger(factory.ledger, problems),
		nearLoop: readNearLoop(factory, config, env),
		outOfLoop: readOutOfLoop(factory, config, env, problems),
		problems,
	};
}

/** The factories' state, as one read of their databases and files saw it. */
export function readState(options: { readonly env?: NodeJS.ProcessEnv; readonly now?: () => number } = {}): State {
	const env = options.env ?? process.env;
	return {
		readAt: (options.now ?? Date.now)(),
		factories: factories(env).map((factory) => readFactory(factory, env)),
	};
}
