// The plugin's texts people read: the rail group's title and the lines it draws.
import { isfPlugin } from "./plugin.ts";

/** The catalog, per language: the test compares the keys of every language. */
export const catalogs = {
	en: {
		factory: "Factory",
		awaiting: (count: number) => (count === 1 ? "1 awaiting approval" : `${count} awaiting approval`),
		items: (count: number) => (count === 1 ? "1 work item" : `${count} work items`),
		runs: (count: number) => (count === 1 ? "1 run" : `${count} runs`),
		shipped: (count: number) => `${count} shipped`,
		cost: (usd: string) => `${usd} spent`,
		nothingAwaiting: "Nothing awaiting approval",
		unavailable: "The factory's state is unavailable",
		approve: "Approve",
		reject: "Reject",
		decided: (decision: "approve" | "reject", id: number) =>
			decision === "approve" ? `Approved #${id}` : `Rejected #${id}`,
		decideFailed: (decision: "approve" | "reject", id: number, why: string) => `Could not ${decision} #${id}: ${why}`,
		workTitle: "New work",
		queueWork: "Queue work",
		queued: (id: number) => `Queued #${id}`,
		queueFailed: (why: string) => `Could not queue: ${why}`,
		nearLoopRun: (minutes: number, lastPass: string) => `near loop: every ${minutes}m · ${lastPass}`,
		nearLoopOff: "near loop: off",
		lastPass: (age: string) => `last pass ${age}`,
		neverPassed: "never passed",
		breakerTripped: (signature: string, count: number) => `near loop tripped: ${signature} ×${count}`,
		outOfLoopOn: (perDay: number) => `out-of-loop: up to ${perDay}/day`,
		outOfLoopOff: "out-of-loop: off",
		nothingUnattended: "out-of-loop: no policy, nothing unattended",
		requiresHuman: (actions: string) => `a human decides: ${actions}`,
		pass: "Run a pass",
		passStarted: "pass started",
		passFinished: (code: number, why: string) =>
			code === 0 ? "pass finished" : `pass finished, code ${code}: ${why}`,
		passNotStarted: (why: string) => `pass could not start: ${why}`,
	},
	de: {
		factory: "Fabrik",
		awaiting: (count: number) => (count === 1 ? "1 wartet auf Freigabe" : `${count} warten auf Freigabe`),
		items: (count: number) => (count === 1 ? "1 Arbeitsschritt" : `${count} Arbeitsschritte`),
		runs: (count: number) => (count === 1 ? "1 Lauf" : `${count} Läufe`),
		shipped: (count: number) => `${count} ausgeliefert`,
		cost: (usd: string) => `${usd} ausgegeben`,
		nothingAwaiting: "Nichts wartet auf Freigabe",
		unavailable: "Der Zustand der Fabrik ist nicht verfügbar",
		approve: "Freigeben",
		reject: "Ablehnen",
		decided: (decision: "approve" | "reject", id: number) =>
			decision === "approve" ? `Freigegeben #${id}` : `Abgelehnt #${id}`,
		decideFailed: (decision: "approve" | "reject", id: number, why: string) =>
			`${decision === "approve" ? "Freigeben" : "Ablehnen"} #${id} fehlgeschlagen: ${why}`,
		workTitle: "Neue Arbeit",
		queueWork: "Arbeit einreihen",
		queued: (id: number) => `Eingereiht #${id}`,
		queueFailed: (why: string) => `Einreihen fehlgeschlagen: ${why}`,
		nearLoopRun: (minutes: number, lastPass: string) => `Near-Loop: alle ${minutes} Min · ${lastPass}`,
		nearLoopOff: "Near-Loop: aus",
		lastPass: (age: string) => `letzter Lauf ${age}`,
		neverPassed: "noch nie gelaufen",
		breakerTripped: (signature: string, count: number) => `Near-Loop gestoppt: ${signature} ×${count}`,
		outOfLoopOn: (perDay: number) => `Out-of-Loop: bis ${perDay}/Tag`,
		outOfLoopOff: "Out-of-Loop: aus",
		nothingUnattended: "Out-of-Loop: keine Policy, nichts unbeaufsichtigt",
		requiresHuman: (actions: string) => `ein Mensch entscheidet: ${actions}`,
		pass: "Lauf starten",
		passStarted: "Lauf gestartet",
		passFinished: (code: number, why: string) => (code === 0 ? "Lauf beendet" : `Lauf beendet, Code ${code}: ${why}`),
		passNotStarted: (why: string) => `Lauf konnte nicht starten: ${why}`,
	},
};

export const messages = isfPlugin.messages(catalogs);
