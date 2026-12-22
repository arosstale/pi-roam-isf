// The Factory group's drawing on a page stand-in (`/v1/testing/page`): the lines the state draws, and the unavailable
// line when the route refuses or the databases are unreadable.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { FactoryState } from "../contract.ts";
import isfWeb, { FactorySection } from "../web.tsx";

/** The state the stub route answers: one item awaiting approval, three work items, two runs, one shipped. */
const STATE: FactoryState = {
	readAt: 1,
	queue: {
		path: "queue.db",
		total: 3,
		byStatus: { awaiting_approval: 1, failed: 2 },
		awaiting: [{ id: 7, title: "Fix the thing", lane: "code", source: "manual" }],
	},
	ledger: { path: "ledger.db", total: 2, shipped: 1, byOutcome: { failed: 1, deployed: 1 }, costUsd: 0.5, lastAt: 2 },
	problems: [],
};

const realFetch = globalThis.fetch;
let page: PageStandIns | undefined;

/** The page with the section drawn, its route answering as `fetch` would. */
async function open(answer: { readonly ok: boolean; readonly state?: FactoryState }): Promise<PageStandIns> {
	globalThis.fetch = (async () => ({
		ok: answer.ok,
		json: async () => answer.state ?? null,
	})) as unknown as typeof fetch;
	const stand = await pageStandIns({ facets: [{ name: "artale.isf", facet: isfWeb }], builtIns: ["coding"] }, context);
	stand.render(<FactorySection />);
	page = stand;
	return stand;
}

afterEach(async () => {
	globalThis.fetch = realFetch;
	if (page !== undefined) {
		const closing = page;
		page = undefined;
		await closing.close(context);
	}
});

it("draws what awaits approval, the queue's count and the ledger's", async () => {
	const { screen, errors } = await open({ ok: true, state: STATE });
	await screen.findByText("1 awaiting approval");
	await screen.findByText("Fix the thing");
	await screen.findByText("3 work items");
	await screen.findByText("2 runs");
	await screen.findByText("1 shipped");
	await screen.findByText("$0.50 spent");
	assert.deepEqual(errors, []);
});

it("says unavailable, not nothing, when the route refuses", async () => {
	const { screen } = await open({ ok: false });
	await screen.findByText("The factory's state is unavailable");
});

it("says unavailable when the databases are unreadable", async () => {
	const { screen } = await open({
		ok: true,
		state: { readAt: 1, queue: null, ledger: null, problems: ["queue: q.db does not exist"] },
	});
	await screen.findByText("The factory's state is unavailable");
});
