// The factory's state on the server: one read of the factory's databases per request, answered as JSON at the
// plugin's route to the owner alone.
import { defineFacet, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { callerKey, Http, OwnerAccess } from "@earendil-works/pi-roam/v1/server";
import { STATE_ROUTE } from "./contract.ts";
import { readState } from "./state.ts";

/** The refusal of a caller without the owner flag: the factory's queue and spend are the owner's. */
const NOT_OWNER = { kind: "error", status: 403, message: "artale.isf: the factory's state is the owner's" } as const;

export default defineFacet((_host, self) => {
	self.contribute(Http, {
		routes: {
			[`GET ${STATE_ROUTE}`]: async (_request, ctx) => {
				const principal = ctx.principal as PiRoamPrincipal | undefined;
				if (principal === undefined || principal.kind !== "person") return NOT_OWNER;
				const access = await ctx.get(OwnerAccess, { callerKey: callerKey(principal) });
				if (!(await until(access.owner, () => true, ctx))) return NOT_OWNER;
				return { kind: "json", value: readState() };
			},
		},
	});
});
