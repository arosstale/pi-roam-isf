// The Factory group's drawing on a page stand-in (`/v1/testing/page`): the factory's lines, the unavailable line when
// the route refuses or the databases are unreadable, and a person's approve and reject, which post the decision to the
// plugin's route and read the state again.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import {
	DECIDE_ROUTE,
	type DecisionResult,
	type FactoryState,
	type NearLoop,
	type OutOfLoop,
	PASS_ROUTE,
	type PassResult,
	QUEUE_ROUTE,
	type QueueResult,
	STATE_ROUTE,
	type State,
} from "../contract.ts";
import isfWeb, { FactorySection } from "../web.tsx";

const QUEUE = {
	path: "queue.db",
	total: 3,
	byStatus: { awaiting_approval: 1, failed: 2, running: 1 },
	awaiting: [{ id: 7, title: "Fix the thing", lane: "code", source: "manual" }],
	running: [{ id: 9, title: "Building the thing", lane: "code", source: "manual" }],
};
const LEDGER = {
	path: "ledger.db",
	total: 2,
	shipped: 1,
	byOutcome: { failed: 1, deployed: 1 },
	costUsd: 0.5,
	lastAt: 2,
	lastOutcome: "failed",
};

const NEAR: NearLoop = {
	enabled: true,
	everyMinutes: 5,
	lastPassAt: 1000,
	passes: 12,
	breaker: { tripped: false, count: 0, signature: null },
};
const OUT: OutOfLoop = {
	autoDeploy: false,
	maxPerDay: 0,
	policy: { may: ["run_tests"], mayNot: ["deploy"], requiresHuman: ["deploy"], maxUnattendedMinutes: 60 },
};

/** The state with one factory, its parts replaced by what `factory` gives. */
function stateOf(factory: Partial<FactoryState> = {}): State {
	return {
		readAt: 1,
		factories: [
			{
				name: "tac",
				root: null,
				queue: QUEUE,
				ledger: LEDGER,
				nearLoop: NEAR,
				outOfLoop: OUT,
				problems: [],
				...factory,
			},
		],
	};
}

const ANSWER: DecisionResult = { decision: "approve", id: 7, ok: true, code: 0, output: '{"approved": true}' };
const QUEUED: QueueResult = {
	ok: true,
	id: 42,
	status: "queued",
	requestId: "manual-1",
	code: 0,
	output: '{"id": 42}',
};
const PASSED: PassResult = { started: true, finished: false, code: null, output: "" };

type Call = { readonly url: string; readonly method: string; readonly body: string | undefined };
let calls: Call[] = [];

const realFetch = globalThis.fetch;
let page: PageStandIns | undefined;

/** The page with the section drawn, its routes answering as `fetch` would: `state` at the state route, an answer at
 * the decision's. */
async function open(answer: {
	readonly state?: State;
	readonly stateOk?: boolean;
	readonly decide?: DecisionResult;
	readonly queued?: QueueResult;
	readonly passed?: PassResult;
}): Promise<PageStandIns> {
	calls = [];
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		const method = init?.method ?? "GET";
		calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });
		if (url === DECIDE_ROUTE) return { ok: true, status: 200, json: async () => answer.decide ?? ANSWER };
		if (url === QUEUE_ROUTE) return { ok: true, status: 200, json: async () => answer.queued ?? QUEUED };
		if (url === PASS_ROUTE) return { ok: true, status: 200, json: async () => answer.passed ?? PASSED };
		return {
			ok: answer.stateOk !== false,
			status: answer.stateOk === false ? 500 : 200,
			json: async () => answer.state ?? stateOf(),
		};
	}) as unknown as typeof fetch;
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

it("draws the factory's queue and ledger, with no decision where the factory has no code root", async () => {
	const { screen, errors } = await open({});
	await screen.findByText("tac");
	await screen.findByText("1 awaiting approval");
	await screen.findByText("Fix the thing");
	await screen.findByText("3 work items");
	await screen.findByText("2 runs");
	await screen.findByText("1 shipped");
	await screen.findByText("$0.50 spent");
	assert.equal(screen.queryByRole("button", { name: "Approve" }), null);
	assert.equal(screen.queryByRole("button", { name: "Reject" }), null);
	assert.deepEqual(errors, []);
});

it("posts a person's approve where the code root is known, says what it answered, and reads the state again", async () => {
	const { screen, user } = await open({ state: stateOf({ root: "C:/factories/tac" }) });
	await user.click(await screen.findByRole("button", { name: "Approve" }));
	await screen.findByText("Approved #7");
	const decide = calls.find((call) => call.method === "POST");
	assert.ok(decide !== undefined);
	assert.equal(decide.url, DECIDE_ROUTE);
	assert.deepEqual(JSON.parse(decide.body ?? "null"), { factory: "tac", id: 7, decision: "approve" });
	await waitFor(() =>
		assert.ok(calls.filter((call) => call.method === "GET" && call.url === STATE_ROUTE).length >= 2),
	);
});

it("posts a reject as the decision reject", async () => {
	const { screen, user } = await open({
		state: stateOf({ root: "C:/factories/tac" }),
		decide: { decision: "reject", id: 7, ok: true, code: 0, output: "{}" },
	});
	await user.click(await screen.findByRole("button", { name: "Reject" }));
	await screen.findByText("Rejected #7");
	const decide = calls.find((call) => call.method === "POST");
	assert.deepEqual(JSON.parse(decide?.body ?? "null"), { factory: "tac", id: 7, decision: "reject" });
});

it("sends the reject's note when one is written", async () => {
	const { screen, user } = await open({
		state: stateOf({ root: "C:/factories/tac" }),
		decide: { decision: "reject", id: 7, ok: true, code: 0, output: "{}" },
	});
	await user.type(await screen.findByRole("textbox", { name: "Note (reject)" }), "not now");
	await user.click(await screen.findByRole("button", { name: "Reject" }));
	await screen.findByText("Rejected #7");
	const asked = calls.find((call) => call.method === "POST");
	assert.deepEqual(JSON.parse(asked?.body ?? "null"), {
		factory: "tac",
		id: 7,
		decision: "reject",
		note: "not now",
	});
});

it("queues new work where the code root is known: the title posts, the queue's item is said, the state is read again", async () => {
	const { screen, user } = await open({ state: stateOf({ root: "C:/factories/tac" }) });
	const field = await screen.findByRole("textbox", { name: "New work" });
	await user.type(field, "Add a feature");
	await user.click(await screen.findByRole("button", { name: "Queue work" }));
	await screen.findByText("Queued #42");
	const queue = calls.find((call) => call.method === "POST" && call.url === QUEUE_ROUTE);
	assert.ok(queue !== undefined);
	assert.deepEqual(JSON.parse(queue.body ?? "null"), { factory: "tac", title: "Add a feature" });
	await waitFor(() =>
		assert.ok(calls.filter((call) => call.method === "GET" && call.url === STATE_ROUTE).length >= 2),
	);
});

it("offers no way to queue work where the factory has no code root", async () => {
	const { screen } = await open({});
	await screen.findByText("tac");
	assert.equal(screen.queryByRole("textbox", { name: "New work" }), null);
	assert.equal(screen.queryByRole("button", { name: "Queue work" }), null);
});

it("draws the running items", async () => {
	const { screen } = await open({});
	await screen.findByText("running: Building the thing");
});

it("draws the queue's other statuses, the last run, and what may run unattended", async () => {
	const { screen } = await open({ state: stateOf({ root: "C:/factories/tac" }) });
	await screen.findByText("failed 2 · running 1");
	await screen.findByText(/last run: failed/);
	await screen.findByText("unattended: run_tests");
});

it("draws the near loop and the out-of-loop contract", async () => {
	const { screen } = await open({
		state: stateOf({
			root: "C:/factories/tac",
			nearLoop: { ...NEAR, lastPassAt: Math.floor(Date.now() / 1000) - 120 },
		}),
	});
	await screen.findByText(/near loop: every 5m · last pass \d+m/);
	await screen.findByText("out-of-loop: off");
	await screen.findByText("a human decides: deploy");
});

it("says the near loop tripped when the breaker is tripped", async () => {
	const { screen } = await open({
		state: stateOf({
			root: "C:/factories/tac",
			nearLoop: { ...NEAR, breaker: { tripped: true, count: 3, signature: "authentication" } },
		}),
	});
	await screen.findByText("near loop tripped: authentication ×3");
});

it("says out-of-loop auto-deploy and its per-day bound when it is on", async () => {
	const { screen } = await open({
		state: stateOf({ root: "C:/factories/tac", outOfLoop: { ...OUT, autoDeploy: true, maxPerDay: 3 } }),
	});
	await screen.findByText("out-of-loop: up to 3/day");
});

it("says nothing runs unattended where there is no policy", async () => {
	const { screen } = await open({
		state: stateOf({ root: "C:/factories/tac", outOfLoop: { autoDeploy: true, maxPerDay: 1, policy: null } }),
	});
	await screen.findByText("out-of-loop: no policy, nothing unattended");
});

it("runs a pass: posts the factory and says it started", async () => {
	const { screen, user } = await open({ state: stateOf({ root: "C:/factories/tac" }) });
	await user.click(await screen.findByRole("button", { name: "Run a pass" }));
	await screen.findByText("pass started");
	const asked = calls.find((call) => call.method === "POST" && call.url === PASS_ROUTE);
	assert.deepEqual(JSON.parse(asked?.body ?? "null"), { factory: "tac" });
});

it("says a pass finished with its code when it returned within the wait", async () => {
	const { screen, user } = await open({
		state: stateOf({ root: "C:/factories/tac" }),
		passed: { started: true, finished: true, code: 0, output: "" },
	});
	await user.click(await screen.findByRole("button", { name: "Run a pass" }));
	await screen.findByText("pass finished");
});

it("offers no pass where the factory has no code root", async () => {
	const { screen } = await open({});
	await screen.findByText("tac");
	assert.equal(screen.queryByRole("button", { name: "Run a pass" }), null);
});

it("says unavailable, not nothing, when the route refuses", async () => {
	const { screen } = await open({ stateOk: false });
	await screen.findByText("The factory's state is unavailable");
});

it("says unavailable when the databases are unreadable", async () => {
	const { screen } = await open({
		state: stateOf({ queue: null, ledger: null, problems: ["queue: q.db does not exist"] }),
	});
	const unavailable = await screen.findAllByText("The factory's state is unavailable");
	assert.ok(unavailable.length >= 1);
});
