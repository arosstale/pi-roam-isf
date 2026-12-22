// What the factory's state is, and where the page reads it: the server fills it from the factory's own databases, the
// page draws it. Data only: every facet imports it.
import { isfPlugin } from "./plugin.ts";

/** The route the page reads the factory's state from (`GET /x/artale.isf/state`). */
export const STATE_ROUTE = isfPlugin.route("state");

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

/** The factory, as one read of its databases saw it: a database that could not be read is `null` and `problems` says
 * why (a missing database is never zero runs). */
export type FactoryState = {
	readonly readAt: number;
	readonly queue: QueueState | null;
	readonly ledger: LedgerState | null;
	readonly problems: string[];
};
