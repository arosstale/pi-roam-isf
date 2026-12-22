// The factory on the page: a group in the coding app's rail, drawn from the plugin's own route: what the factory's
// queue holds, what awaits a person's approval, and what its ledger recorded.
import { Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, SIGN_IN_STORAGE, Translations } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CodingRailSection, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState } from "react";
import { type FactoryState, STATE_ROUTE } from "./contract.ts";
import { messages } from "./messages.ts";
import { isfPlugin } from "./plugin.ts";

/** How often the rail reads the factory's state again, in milliseconds. */
const REFRESH_MS = 15_000;

/** What one read of the factory's state is so far. */
type Loaded =
	| { readonly kind: "loading" }
	| { readonly kind: "failed" }
	| { readonly kind: "ready"; readonly state: FactoryState };

/** The page's sign-in as the server's routes read it: its bearer when it keeps one, nothing otherwise. */
function authHeaders(): Record<string, string> {
	const token = localStorage.getItem(SIGN_IN_STORAGE);
	return token === null ? {} : { authorization: `Bearer ${token}` };
}

/** The factory's state: read on mount and every 15 seconds. */
function useFactoryState(): Loaded {
	const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
	useEffect(() => {
		let live = true;
		const load = () => {
			void fetch(STATE_ROUTE, { headers: { accept: "application/json", ...authHeaders() } })
				.then((response) => {
					if (!response.ok) throw new Error(`the route answered ${response.status}`);
					return response.json() as Promise<FactoryState>;
				})
				.then((state) => {
					if (live) setLoaded({ kind: "ready", state });
				})
				.catch(() => {
					if (live) setLoaded({ kind: "failed" });
				});
		};
		load();
		const timer = setInterval(load, REFRESH_MS);
		return () => {
			live = false;
			clearInterval(timer);
		};
	}, []);
	return loaded;
}

/** The factory: its queue, the items awaiting approval, and its ledger's runs. Draws nothing while it loads. */
export function FactorySection() {
	const { t } = useMessages(messages);
	const loaded = useFactoryState();
	if (loaded.kind === "loading") return null;
	if (loaded.kind === "failed") return <Text data-isf-unavailable="">{t("unavailable")}</Text>;
	const { queue, ledger } = loaded.state;
	if (queue === null && ledger === null) return <Text data-isf-unavailable="">{t("unavailable")}</Text>;

	const awaiting = queue?.byStatus.awaiting_approval ?? 0;
	return (
		<Stack data-isf-factory="" gap="small">
			{(queue === null || ledger === null) && <Text data-isf-unavailable="">{t("unavailable")}</Text>}
			{queue !== null && (
				<>
					<Text data-isf-awaiting={awaiting}>
						{awaiting === 0 ? t("nothingAwaiting") : t("awaiting", awaiting)}
					</Text>
					{queue.awaiting.map((item) => (
						<Text data-isf-item={item.id} key={item.id}>
							{item.title}
						</Text>
					))}
					<Text>{t("items", queue.total)}</Text>
				</>
			)}
			{ledger !== null && (
				<>
					<Text>{t("runs", ledger.total)}</Text>
					<Text>{t("shipped", ledger.shipped)}</Text>
					<Text>{t("cost", `$${ledger.costUsd.toFixed(2)}`)}</Text>
				</>
			)}
		</Stack>
	);
}

/** The factory's group in the coding rail: below Pinned (10) and Places (50). */
const FACTORY_SECTION: CodingRailSection = {
	slot: "body",
	part: isfPlugin.id("factory"),
	title: messages.message("factory"),
	order: 60,
	component: FactorySection,
};

export default defineFacet((_host, self) => {
	self.contribute(CodingRailSections, [FACTORY_SECTION]);
	self.contribute(Translations, messages.translations);
});
