// The factory's state on the server: one read of the factory's databases per request, answered as JSON at the
// plugin's route.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { STATE_ROUTE } from "./contract.ts";
import { readState } from "./state.ts";

export default defineFacet((_host, self) => {
	self.contribute(Http, {
		routes: {
			[`GET ${STATE_ROUTE}`]: async () => ({ kind: "json", value: readState() }),
		},
	});
});
