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
	PASS_ROUTE,
	type PassResult,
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
async function decide(factory: string, id: number, decision: Decision, note?: string): Promise<DecisionResult> {
	const response = await fetch(DECIDE_ROUTE, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json", ...authHeaders() },
		body: JSON.stringify({ factory, id, decision, ...(note === undefined || note.length === 0 ? {} : { note }) }),
	});
	if (!response.ok) throw new Error(`the route answered ${response.status}`);
	return (await response.json()) as DecisionResult;
}

/** Runs one pass of the factory's near loop now through the plugin's route. */
async function pass(factory: string): Promise<PassResult> {
	const response = await fetch(PASS_ROUTE, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json", ...authHeaders() },
		body: JSON.stringify({ factory }),
	});
	if (!response.ok) throw new Error(`the route answered ${response.status}`);
	return (await response.json()) as PassResult;
}

/** The queue's other statuses, in a line: `failed 372 · rejected 1` (awaiting approval has its own line). */
function statusPairs(byStatus: Readonly<Record<string, number>>): string {
	return Object.entries(byStatus)
		.filter(([status]) => status !== "awaiting_approval" && status.length > 0)
		.sort(([, a], [, b]) => b - a)
		.map(([status, count]) => `${status} ${count}`)
		.join(" · ");
}

/** How long ago, in a few characters: seconds, minutes, hours or days. */
function ago(at: number): string {
	const seconds = Math.max(0, Math.round(Date.now() / 1000 - at));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `${hours}h`;
	return `${Math.round(hours / 24)}d`;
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
					{queue.running.map((item) => (
						<Text data-isf-running={item.id} key={`running-${item.id}`}>
							{t("runningItem", item.title)}
						</Text>
					))}
					<Text>{t("items", queue.total)}</Text>
					{statusPairs(queue.byStatus).length > 0 && (
						<Text data-isf-statuses="">{statusPairs(queue.byStatus)}</Text>
					)}
				</>
			)}
			{ledger !== null && (
				<>
					<Text>{t("runs", ledger.total)}</Text>
					<Text>{t("shipped", ledger.shipped)}</Text>
					<Text>{t("cost", `$${ledger.costUsd.toFixed(2)}`)}</Text>
					{ledger.lastOutcome !== null && (
						<Text data-isf-last-run={ledger.lastOutcome}>
							{t("lastRun", ledger.lastOutcome, ledger.lastAt === null ? "—" : ago(ledger.lastAt))}
						</Text>
					)}
				</>
			)}
			<Loops factory={factory} onChanged={onChanged} />
			{factory.root !== null && <Ask factory={factory.name} onChanged={onChanged} />}
		</Stack>
	);
}

/** The two loops: the near loop (the trigger, its last pass, the breaker) and out of the loop (auto-deploy and the
 * policy's contract) — and, where the factory's code root is known, the button that runs a pass now. */
function Loops({ factory, onChanged }: { readonly factory: FactoryState; readonly onChanged: () => void }) {
	const { t } = useMessages(messages);
	const { nearLoop: near, outOfLoop: out } = factory;
	const lastPass = near.lastPassAt === null ? t("neverPassed") : t("lastPass", ago(near.lastPassAt));
	return (
		<Stack gap="small">
			{near.enabled !== null && (
				<Text data-isf-near-loop={near.enabled ? "on" : "off"}>
					{near.enabled ? t("nearLoopRun", near.everyMinutes ?? 0, lastPass) : t("nearLoopOff")}
				</Text>
			)}
			{near.enabled === null && near.lastPassAt !== null && <Text data-isf-near-loop="unknown">{lastPass}</Text>}
			{near.breaker?.tripped && (
				<Text data-isf-breaker="">{t("breakerTripped", near.breaker.signature ?? "", near.breaker.count)}</Text>
			)}
			{out.autoDeploy !== null && (
				<Text data-isf-out-of-loop={out.autoDeploy ? "on" : "off"}>
					{out.autoDeploy ? t("outOfLoopOn", out.maxPerDay ?? 0) : t("outOfLoopOff")}
				</Text>
			)}
			{out.policy !== null && out.policy.may.length > 0 && (
				<Text data-isf-may="">{t("mayRun", out.policy.may.join(", "))}</Text>
			)}
			{out.policy !== null && out.policy.requiresHuman.length > 0 && (
				<Text data-isf-requires-human="">{t("requiresHuman", out.policy.requiresHuman.join(", "))}</Text>
			)}
			{factory.root !== null && out.policy === null && <Text data-isf-no-policy="">{t("nothingUnattended")}</Text>}
			{factory.root !== null && <Pass factory={factory.name} onChanged={onChanged} />}
		</Stack>
	);
}

/** Runs one pass of the factory's own near loop now, and says whether it finished or is still running. */
function Pass({ factory, onChanged }: { readonly factory: string; readonly onChanged: () => void }) {
	const { t } = useMessages(messages);
	const [pending, setPending] = useState(false);
	const [answer, setAnswer] = useState<string | undefined>();
	const run = (): void => {
		setPending(true);
		setAnswer(undefined);
		void pass(factory)
			.then((result) => {
				setAnswer(
					result.started
						? result.finished
							? t("passFinished", result.code ?? 0, lastLine(result.output))
							: t("passStarted")
						: t("passNotStarted", lastLine(result.output)),
				);
			})
			.catch((error: unknown) => {
				setAnswer(t("passNotStarted", error instanceof Error ? error.message : String(error)));
			})
			.finally(() => {
				setPending(false);
				onChanged();
			});
	};
	return (
		<Stack gap="small">
			<Button data-isf-pass="" disabled={pending} pending={pending} onClick={run}>
				{t("pass")}
			</Button>
			{answer !== undefined && <Text data-isf-answer="">{answer}</Text>}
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
	const [note, setNote] = useState("");
	const act = (decision: Decision): void => {
		setPending(decision);
		setAnswer(undefined);
		void decide(factory, id, decision, decision === "reject" ? note.trim() : undefined)
			.then((result) => {
				setAnswer(
					result.ok ? t("decided", decision, id) : t("decideFailed", decision, id, lastLine(result.output)),
				);
				if (result.ok) setNote("");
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
			<Input
				aria-label={t("rejectNote")}
				data-isf-reject-note={id}
				placeholder={t("rejectNote")}
				value={note}
				onChange={(event) => setNote(event.target.value)}
			/>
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
