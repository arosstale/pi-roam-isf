// Reading the factories' state from their own databases: read-only, and by the stored layout alone (no factory code
// imported). A database that cannot be read is reported, never shown as an empty one.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AwaitingItem, FactoryState, LedgerState, QueueState, State } from "./contract.ts";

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

/** A top-level `key: value` of a `tsf.config.yaml` text: the plain scalars the state needs, never a YAML library. */
export function configValue(text: string, key: string): string | undefined {
	for (const line of text.split(/\r?\n/)) {
		if (line.trimStart().startsWith("#")) continue;
		if (/^\s/.test(line)) continue; // a nested key: not a top-level setting
		const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(line);
		if (match === null || match[1] !== key) continue;
		let value = (match[2] ?? "").trim();
		if (value.startsWith("#")) return undefined;
		const quote = value[0];
		if ((quote === '"' || quote === "'") && value.length > 1 && value.endsWith(quote)) value = value.slice(1, -1);
		return value.length === 0 ? undefined : value;
	}
	return undefined;
}

/** A path a config names: relative to the config's own folder (the factory's own), `~` from home, absolute as is. */
function resolveFrom(configFile: string, value: string): string {
	if (value === "~") return homedir();
	if (value.startsWith("~/") || value.startsWith("~\\")) return join(homedir(), value.slice(2));
	if (isAbsolute(value)) return value;
	return join(dirname(configFile), value);
}

/** The factory at `root`: `tsf.config.yaml` names it and its databases (relative to the file, the factory's own);
 * whatever it does not name is the environment's, else `~/.dpi`'s. */
export function factoryAt(root: string, env: NodeJS.ProcessEnv = process.env): FactoryRef {
	const config = join(root, "tsf.config.yaml");
	let text = "";
	try {
		text = readFileSync(config, "utf8");
	} catch {
		// A root with no config: its folder names it and the environment's databases are its own.
	}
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
		const rows = db
			.prepare(
				"select id, title, lane, source from work_items where status = 'awaiting_approval' order by updated_at desc limit ?",
			)
			.all(AWAITING_MAX);
		const awaiting: AwaitingItem[] = (rows as readonly Record<string, unknown>[]).map((row) => ({
			id: Number(row.id),
			title: String(row.title ?? ""),
			lane: String(row.lane ?? ""),
			source: String(row.source ?? ""),
		}));
		queue = { path, total, byStatus, awaiting };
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
		ledger = {
			path,
			total: Number(totals.n),
			shipped: Number(totals.shipped),
			byOutcome,
			costUsd: Number(totals.cost),
			lastAt: totals.last === null || totals.last === undefined ? null : Number(totals.last),
		};
	});
	return ledger;
}

/** One factory, as one read of its two databases saw it. */
export function readFactory(factory: FactoryRef): FactoryState {
	const problems: string[] = [];
	return {
		name: factory.name,
		root: factory.root,
		queue: readQueue(factory.queue, problems),
		ledger: readLedger(factory.ledger, problems),
		problems,
	};
}

/** The factories' state, as one read of their databases saw it. */
export function readState(options: { readonly env?: NodeJS.ProcessEnv; readonly now?: () => number } = {}): State {
	const env = options.env ?? process.env;
	return {
		readAt: (options.now ?? Date.now)(),
		factories: factories(env).map(readFactory),
	};
}
