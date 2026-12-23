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

/** The route the near loop's pass now goes to (`POST /x/artale.isf/pass`). */
export const PASS_ROUTE = isfPlugin.route("pass");

/** One work item in the queue: awaiting a person's approval, or running. */
export type WorkItem = {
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
	readonly awaiting: WorkItem[];
	/** The items a worker holds now, newest first, up to five. */
	readonly running: WorkItem[];
};

/** The ledger: the runs the factory made, by outcome. */
export type LedgerState = {
	readonly path: string;
	readonly total: number;
	readonly shipped: number;
	readonly byOutcome: Record<string, number>;
	readonly costUsd: number;
	readonly lastAt: number | null;
	/** The outcome of the most recent run (`at` the latest); `null` when the ledger holds none. */
	readonly lastOutcome: string | null;
};

/** The near loop: the trigger that claims the queue and runs the phases, and how it last fared. */
export type NearLoop = {
	/** `trigger.enabled` in the factory's config; `null` when no config says. */
	readonly enabled: boolean | null;
	/** `trigger.every_minutes` in the factory's config. */
	readonly everyMinutes: number | null;
	/** When the trigger last ran a pass (the queue's own usage record of it), in Unix seconds. */
	readonly lastPassAt: number | null;
	/** How many passes the queue's usage record counts. */
	readonly passes: number | null;
	/** The outage breaker: the same infrastructure failure repeated, which stops the near loop. */
	readonly breaker: {
		readonly tripped: boolean;
		readonly count: number;
		readonly signature: string | null;
	} | null;
};

/** Out of the loop: the auto-deploy switch and the operator policy's contract. No policy permits nothing unattended. */
export type OutOfLoop = {
	/** `auto_deploy.enabled` in the factory's config. */
	readonly autoDeploy: boolean | null;
	/** `auto_deploy.max_per_day` in the factory's config. */
	readonly maxPerDay: number | null;
	/** The policy's `out_of_loop` contract; `null` when there is no policy (which the factory reads as "nothing"). */
	readonly policy: {
		readonly may: string[];
		readonly mayNot: string[];
		readonly requiresHuman: string[];
		readonly maxUnattendedMinutes: number | null;
	} | null;
};

/** One factory: its name, its code root when known (`ISF_FACTORIES`), and what its databases and files held. A database
 * that could not be read is `null` and `problems` says why (a missing database is never zero runs). A factory with no
 * root can be read, never decided on: approve and reject run the factory's own code. */
export type FactoryState = {
	readonly name: string;
	readonly root: string | null;
	readonly queue: QueueState | null;
	readonly ledger: LedgerState | null;
	readonly nearLoop: NearLoop;
	readonly outOfLoop: OutOfLoop;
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

/** What running a near-loop pass answered: whether it started, and whether it finished within the wait. */
export type PassResult = {
	readonly started: boolean;
	readonly finished: boolean;
	readonly code: number | null;
	readonly output: string;
};
