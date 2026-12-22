// The factory's state on the server: one read of the factory's databases per request, answered as JSON at the
// plugin's route to the owner alone.
import { type Ctx, defineFacet, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { callerKey, Http, OwnerAccess } from "@earendil-works/pi-roam/v1/server";
import { STATE_ROUTE } from "./contract.ts";
import { readState } from "./state.ts";

/** The refusal of a caller without the owner flag: the factory's queue and spend are the owner's. */
const NOT_OWNER = { kind: "error", status: 403, message: "artale.isf: the factory's state is the owner's" } as const;

/** Whether this caller may read the factory's state: a person with the owner flag, read live from the things store. */
export async function mayReadState(ctx: Ctx): Promise<boolean> {
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	if (principal === undefined || principal.kind !== "person") return false;
	const access = await ctx.get(OwnerAccess, { callerKey: callerKey(principal) });
	return await until(access.owner, () => true, ctx);
}

export default defineFacet((_host, self) => {
	self.contribute(Http, {
		routes: {
			[`GET ${STATE_ROUTE}`]: async (_request, ctx) => {
				if (!(await mayReadState(ctx))) return NOT_OWNER;
				return { kind: "json", value: readState() };
			},
		},
	});
});
