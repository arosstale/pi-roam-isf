// The state route is the owner's, and so is a decision: the owner reads the factories' state and decides, a signed-in
// person who is not the owner is refused, and a request with no sign-in never reaches the handler. The real server
// in-process, with this plugin loaded. Windows skips it: the test server stages a plugin by symlink, which Windows
// refuses (ERNDL-1059); what it would prove of the admission is `admission.test.ts`, whose stub context answers the
// owner flag.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { DECIDE_ROUTE, PASS_ROUTE, QUEUE_ROUTE, STATE_ROUTE, type State } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SKIP =
	process.platform === "win32" ? "the test server stages a plugin by symlink; Windows refuses (ERNDL-1059)" : false;

let server: TestServer | undefined;
before(async () => {
	if (SKIP === false) server = await testServer({ plugins: [ROOT] }, context);
});
after(async () => {
	await server?.close(context);
});

/** One of the test's server's routes as `token` reads it, or with no sign-in when there is no token. */
async function call(path: string, init?: RequestInit, token?: string): Promise<Response> {
	assert.ok(server !== undefined, "the test's server started");
	const headers: Record<string, string> = { ...(init?.headers as Record<string, string> | undefined) };
	if (token !== undefined) headers.authorization = `Bearer ${token}`;
	return await fetch(`http://127.0.0.1:${server.port}${path}`, { ...init, headers });
}

it("answers the factories' state to the owner", { skip: SKIP }, async () => {
	const at = await owner(server as TestServer, context);
	const response = await call(STATE_ROUTE, undefined, (server as TestServer).token(at));
	assert.equal(response.status, 200);
	const body = (await response.json()) as State;
	assert.equal(typeof body.readAt, "number");
	assert.ok(Array.isArray(body.factories));
	assert.ok(body.factories.length >= 1);
});

it("refuses a signed-in person who is not the owner", { skip: SKIP }, async () => {
	const ann = await person(server as TestServer, { name: "Ann" }, context);
	const response = await call(STATE_ROUTE, undefined, (server as TestServer).token(ann));
	assert.equal(response.status, 403);
	assert.equal(await response.text(), "artale.isf: the factories' state is the owner's");
	const decision = await call(
		DECIDE_ROUTE,
		{ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) },
		(server as TestServer).token(ann),
	);
	assert.equal(decision.status, 403);
});

it("refuses a request with no sign-in before the handler", { skip: SKIP }, async () => {
	const response = await call(STATE_ROUTE);
	assert.equal(response.status, 401);
	const decision = await call(DECIDE_ROUTE, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ factory: "default", id: 1, decision: "approve" }),
	});
	assert.equal(decision.status, 401);

	const pass = await call(PASS_ROUTE, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ factory: "default" }),
	});
	assert.equal(pass.status, 401);
});

it("refuses a body that is no decision, and a factory with no code root", { skip: SKIP }, async () => {
	const at = await owner(server as TestServer, context);
	const token = (server as TestServer).token(at);
	const post = (body: unknown) =>
		call(
			DECIDE_ROUTE,
			{ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
			token,
		);

	const malformed = await post({ factory: "default", id: "seven", decision: "approve" });
	assert.equal(malformed.status, 400);
	assert.match(await malformed.text(), /artale\.isf: id must be a positive integer/);

	const undecided = await post({ factory: "default", id: 1, decision: "maybe" });
	assert.equal(undecided.status, 400);
	assert.match(await undecided.text(), /artale\.isf: decision must be approve or reject/);

	const unknown = await post({ factory: "nope", id: 1, decision: "approve" });
	assert.equal(unknown.status, 404);

	// The default factory (no ISF_FACTORIES here) can be read, never decided on: no code root to run.
	const rootless = await post({ factory: "default", id: 1, decision: "approve" });
	assert.equal(rootless.status, 409);
	assert.match(await rootless.text(), /has no code root/);

	const empty = await call(
		QUEUE_ROUTE,
		{
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ factory: "default", title: "  " }),
		},
		token,
	);
	assert.equal(empty.status, 400);
	assert.match(await empty.text(), /artale\.isf: title must be a non-empty string/);

	const queueRootless = await call(
		QUEUE_ROUTE,
		{
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ factory: "default", title: "Add a feature" }),
		},
		token,
	);
	assert.equal(queueRootless.status, 409);
});
