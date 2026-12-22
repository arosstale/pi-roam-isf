// What a factory is, where the page reads its state and where a person's decision goes: the server fills the state from
// the factories' own databases and runs a factory's own trigger for a decision; the page draws it. Data only: every
// facet imports it.
import { isfPlugin } from "./plugin.ts";

/** The route the page reads the factories' state from (`GET /x/artale.isf/state`). */
export const STATE_ROUTE = isfPlugin.route("state");

/** The route a person's approve or reject goes to (`POST /x/artale.isf/decide`). */
export const DECIDE_ROUTE = isfPlugin.route("decide");

/** The route a person's request for new work goes to (`POST /x/artale.isf/queue`). */
export const QUEUE_ROUTE = isfPlugin.route("queue");

/** One work item awaiting a person's approval. */
export type AwaitingItem = {
	readonly id: number;
	readonly title: string;
	readonly lane: string;
	readonly source: string;
};

/** The queue: the work items the factory holds, by status, and the ones awaiting approval. */
export type QueueState = {
	readonly path: string;
	readonly total: number;
	readonly byStatus: Record<string, number>;
	readonly awaiting: AwaitingItem[];
};

/** The ledger: the runs the factory made, by outcome. */
export type LedgerState = {
	readonly path: string;
	readonly total: number;
	readonly shipped: number;
	readonly byOutcome: Record<string, number>;
	readonly costUsd: number;
	readonly lastAt: number | null;
};

/** One factory: its name, its code root when known (`ISF_FACTORIES`), and what its databases held. A database that
 * could not be read is `null` and `problems` says why (a missing database is never zero runs). A factory with no root
 * can be read, never decided on: approve and reject run the factory's own code. */
export type FactoryState = {
	readonly name: string;
	readonly root: string | null;
	readonly queue: QueueState | null;
	readonly ledger: LedgerState | null;
	readonly problems: string[];
};

/** The factories this Pi can see, as one read saw them. */
export type State = {
	readonly readAt: number;
	readonly factories: FactoryState[];
};

/** A person's decision on one item awaiting approval. */
export type Decision = "approve" | "reject";

/** What the factory's own trigger answered to a decision: its exit code and what it printed. */
export type DecisionResult = {
	readonly decision: Decision;
	readonly id: number;
	readonly ok: boolean;
	readonly code: number | null;
	readonly output: string;
};

/** What queuing new work answered: the factory's own queue's item (its id and status), or why it failed. */
export type QueueResult = {
	readonly ok: boolean;
	readonly id: number | null;
	readonly status: string | null;
	readonly requestId: string | null;
	readonly code: number | null;
	readonly output: string;
};
