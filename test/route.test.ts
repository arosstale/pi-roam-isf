// The state route is the owner's: the owner reads the factory's state, a signed-in person who is not the owner is
// refused, and a request with no sign-in never reaches the handler. The real server in-process, with this plugin
// loaded. Windows skips it: the test server stages a plugin by symlink, which Windows refuses (ERNDL-1059); what it
// would prove of the admission is `admission.test.ts`, whose stub context answers the owner flag.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type FactoryState, STATE_ROUTE } from "../contract.ts";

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

/** The state route of the test's server as `token` reads it, or with no sign-in when there is no token. */
async function state(token?: string): Promise<Response> {
	assert.ok(server !== undefined, "the test's server started");
	const headers: Record<string, string> = token === undefined ? {} : { authorization: `Bearer ${token}` };
	const response = await fetch(`http://127.0.0.1:${server.port}${STATE_ROUTE}`, { headers });
	return response;
}

it("answers the factory's state to the owner", { skip: SKIP }, async () => {
	const at = await owner(server as TestServer, context);
	const response = await state((server as TestServer).token(at));
	assert.equal(response.status, 200);
	const body = (await response.json()) as FactoryState;
	assert.equal(typeof body.readAt, "number");
	assert.ok(Array.isArray(body.problems));
});

it("refuses a signed-in person who is not the owner", { skip: SKIP }, async () => {
	const ann = await person(server as TestServer, { name: "Ann" }, context);
	const response = await state((server as TestServer).token(ann));
	assert.equal(response.status, 403);
	assert.equal(await response.text(), "artale.isf: the factory's state is the owner's");
});

it("refuses a request with no sign-in before the handler", { skip: SKIP }, async () => {
	const response = await state();
	assert.equal(response.status, 401);
});
