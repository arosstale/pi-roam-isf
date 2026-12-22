// The factories on the page: a group in the coding app's rail, drawn from the plugin's own routes: what each factory's
// queue holds, what awaits a person's approval (with the person's approve and reject, where the factory's code root is
// known), and what its ledger recorded.
import { Button, Input, Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, SIGN_IN_STORAGE, Translations } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CodingRailSection, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	DECIDE_ROUTE,
	type Decision,
	type DecisionResult,
	type FactoryState,
	QUEUE_ROUTE,
	type QueueResult,
	STATE_ROUTE,
	type State,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { isfPlugin } from "./plugin.ts";

/** How often the rail reads the factories' state again, in milliseconds. */
const REFRESH_MS = 15_000;

/** What one read of the factories' state is so far. */
type Loaded =
	| { readonly kind: "loading" }
	| { readonly kind: "failed" }
	| { readonly kind: "ready"; readonly state: State };

/** The page's sign-in as the server's routes read it: its bearer when it keeps one, nothing otherwise. */
function authHeaders(): Record<string, string> {
	const token = localStorage.getItem(SIGN_IN_STORAGE);
	return token === null ? {} : { authorization: `Bearer ${token}` };
}

/** The factories' state: read on mount and every 15 seconds, and again when `reload` is called. */
function useFactoryState(): { readonly loaded: Loaded; readonly reload: () => void } {
	const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
	const load = useRef<() => void>(() => {});
	useEffect(() => {
		let live = true;
		const read = () => {
			void fetch(STATE_ROUTE, { headers: { accept: "application/json", ...authHeaders() } })
				.then((response) => {
					if (!response.ok) throw new Error(`the route answered ${response.status}`);
					return response.json() as Promise<State>;
				})
				.then((state) => {
					if (live) setLoaded({ kind: "ready", state });
				})
				.catch(() => {
					if (live) setLoaded({ kind: "failed" });
				});
		};
		load.current = read;
		read();
		const timer = setInterval(read, REFRESH_MS);
		return () => {
			live = false;
			clearInterval(timer);
		};
	}, []);
	const reload = useCallback(() => load.current(), []);
	return { loaded, reload };
}

/** Sends a person's decision to the plugin's route and answers what the factory's trigger said. */
async function decide(factory: string, id: number, decision: Decision): Promise<DecisionResult> {
	const response = await fetch(DECIDE_ROUTE, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json", ...authHeaders() },
		body: JSON.stringify({ factory, id, decision }),
	});
	if (!response.ok) throw new Error(`the route answered ${response.status}`);
	return (await response.json()) as DecisionResult;
}

/** Queues new work in the factory through the plugin's route and answers the item its own queue made. */
async function queueWork(factory: string, title: string): Promise<QueueResult> {
	const response = await fetch(QUEUE_ROUTE, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json", ...authHeaders() },
		body: JSON.stringify({ factory, title }),
	});
	if (!response.ok) throw new Error(`the route answered ${response.status}`);
	return (await response.json()) as QueueResult;
}

/** The factories: each one's queue, the items awaiting approval with a person's answer, and the ledger's runs. */
export function FactorySection() {
	const { t } = useMessages(messages);
	const { loaded, reload } = useFactoryState();
	if (loaded.kind === "loading") return null;
	if (loaded.kind === "failed") return <Text data-isf-unavailable="">{t("unavailable")}</Text>;
	return (
		<Stack data-isf-factory="" gap="small">
			{loaded.state.factories.map((factory) => (
				<FactoryLines factory={factory} key={factory.name} onChanged={reload} />
			))}
		</Stack>
	);
}

/** One factory: its name, its queue, what awaits approval and the ledger's numbers. Draws nothing for a database it
 * could not read but says unavailable, and offers approve and reject only where the factory's code root is known. */
function FactoryLines({ factory, onChanged }: { readonly factory: FactoryState; readonly onChanged: () => void }) {
	const { t } = useMessages(messages);
	const { queue, ledger } = factory;
	const awaiting = queue?.byStatus.awaiting_approval ?? 0;
	return (
		<Stack data-isf-factory-name={factory.name} gap="small">
			<Text data-isf-name={factory.name}>{factory.name}</Text>
			{(queue === null || ledger === null) && <Text data-isf-unavailable="">{t("unavailable")}</Text>}
			{queue !== null && (
				<>
					<Text data-isf-awaiting={awaiting}>
						{awaiting === 0 ? t("nothingAwaiting") : t("awaiting", awaiting)}
					</Text>
					{queue.awaiting.map((item) => (
						<Stack gap="small" key={item.id}>
							<Text data-isf-item={item.id}>{item.title}</Text>
							{factory.root !== null && <Decide factory={factory.name} id={item.id} onChanged={onChanged} />}
						</Stack>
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
			{factory.root !== null && <Ask factory={factory.name} onChanged={onChanged} />}
		</Stack>
	);
}

/** A person's request for new work: a title, and Queue work — the factory's own queue takes it from there. */
function Ask({ factory, onChanged }: { readonly factory: string; readonly onChanged: () => void }) {
	const { t } = useMessages(messages);
	const [title, setTitle] = useState("");
	const [pending, setPending] = useState(false);
	const [answer, setAnswer] = useState<string | undefined>();
	const submit = (): void => {
		const text = title.trim();
		if (text.length === 0 || pending) return;
		setPending(true);
		setAnswer(undefined);
		void queueWork(factory, text)
			.then((result) => {
				setAnswer(result.ok ? t("queued", result.id ?? 0) : t("queueFailed", lastLine(result.output)));
				if (result.ok) setTitle("");
			})
			.catch((error: unknown) => {
				setAnswer(t("queueFailed", error instanceof Error ? error.message : String(error)));
			})
			.finally(() => {
				setPending(false);
				onChanged();
			});
	};
	return (
		<Stack gap="small">
			<Input
				aria-label={t("workTitle")}
				data-isf-work-title=""
				placeholder={t("workTitle")}
				value={title}
				onChange={(event) => setTitle(event.target.value)}
			/>
			<Button data-isf-queue="" disabled={pending || title.trim().length === 0} pending={pending} onClick={submit}>
				{t("queueWork")}
			</Button>
			{answer !== undefined && <Text data-isf-answer="">{answer}</Text>}
		</Stack>
	);
}

/** A person's approve and reject for one item awaiting approval, and what the factory answered. */
function Decide({
	factory,
	id,
	onChanged,
}: {
	readonly factory: string;
	readonly id: number;
	readonly onChanged: () => void;
}) {
	const { t } = useMessages(messages);
	const [pending, setPending] = useState<Decision | undefined>();
	const [answer, setAnswer] = useState<string | undefined>();
	const act = (decision: Decision): void => {
		setPending(decision);
		setAnswer(undefined);
		void decide(factory, id, decision)
			.then((result) => {
				setAnswer(
					result.ok ? t("decided", decision, id) : t("decideFailed", decision, id, lastLine(result.output)),
				);
			})
			.catch((error: unknown) => {
				setAnswer(t("decideFailed", decision, id, error instanceof Error ? error.message : String(error)));
			})
			.finally(() => {
				setPending(undefined);
				onChanged();
			});
	};
	return (
		<Stack gap="small">
			<Stack direction="row" gap="small">
				<Button
					data-isf-approve={id}
					disabled={pending !== undefined}
					pending={pending === "approve"}
					semantic="positive"
					onClick={() => act("approve")}
				>
					{t("approve")}
				</Button>
				<Button
					data-isf-reject={id}
					disabled={pending !== undefined}
					pending={pending === "reject"}
					semantic="negative"
					onClick={() => act("reject")}
				>
					{t("reject")}
				</Button>
			</Stack>
			{answer !== undefined && <Text data-isf-answer="">{answer}</Text>}
		</Stack>
	);
}

/** The last line an output printed, cut short: a refusal's reason (a traceback ends with it) without the noise. */
function lastLine(output: string): string {
	const lines = output.split(/\r?\n/).filter((each) => each.trim().length > 0);
	const line = lines[lines.length - 1]?.trim() ?? output.trim();
	return line.length > 200 ? `${line.slice(0, 200)}…` : line;
}

/** The factories' group in the coding rail: below Pinned (10) and Places (50). */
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
