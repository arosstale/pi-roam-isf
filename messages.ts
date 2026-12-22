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
	},
};

export const messages = isfPlugin.messages(catalogs);
