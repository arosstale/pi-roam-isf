// Who may read the factory's state: the owner alone. `OwnerAccess` answers the owner flag; the context here is a stub
// that answers it, since the real server's admission is the route test's (`route.test.ts`).
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { mayReadState } from "../server.ts";

const owner = { kind: "person", person: "p-owner", name: "Owner" } as unknown as PiRoamPrincipal;
const guest = { kind: "person", person: "p-guest", name: "Guest" } as unknown as PiRoamPrincipal;
const worker = { kind: "worker", session: "s-1" } as unknown as PiRoamPrincipal;

/** A request's context as the route gets it: its principal, and the owner flag `OwnerAccess` answers for them. */
function ctxFor(principal: PiRoamPrincipal | undefined, isOwner: boolean): Ctx {
	const owner4 = {
		watch: async () => ({
			value: isOwner,
			stop: async () => {},
		}),
	};
	return {
		principal,
		abortSignal: context.abortSignal,
		get: async () => ({ owner: owner4 }),
	} as unknown as Ctx;
}

it("lets the owner read the state", async () => {
	assert.equal(await mayReadState(ctxFor(owner, true)), true);
});

it("refuses a signed-in person who is not the owner", async () => {
	assert.equal(await mayReadState(ctxFor(guest, false)), false);
});

it("refuses a worker or server caller before asking the things store", async () => {
	let asked = false;
	const ctx = {
		principal: worker,
		get: async () => {
			asked = true;
			throw new Error("must not ask the store for a caller that is no person");
		},
	} as unknown as Ctx;
	assert.equal(await mayReadState(ctx), false);
	assert.equal(asked, false);
});

it("refuses a request with no principal", async () => {
	assert.equal(await mayReadState(ctxFor(undefined, true)), false);
});
