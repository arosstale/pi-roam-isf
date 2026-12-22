// The near loop, run now: the factory's own trigger for one pass (`adw_trigger.py --once`), the same command its
// scheduled task runs. A pass may take minutes: the answer says whether it finished within the wait, or is still running.
import { spawn } from "node:child_process";
import type { PassResult } from "./contract.ts";
import type { FactoryRef } from "./state.ts";

/** How long the answer waits for the pass to finish, in milliseconds. */
export const PASS_WAIT_MS = 3000;

/** How much of what a finished pass printed is kept as the answer. */
const OUTPUT_MAX = 4000;

/** Runs the factory's own trigger for one pass, in the factory's folder with its databases. */
export async function runPass(factory: FactoryRef, waitMs = PASS_WAIT_MS): Promise<PassResult> {
	const root = factory.root;
	if (root === null) {
		return {
			started: false,
			finished: false,
			code: null,
			output: `factory ${factory.name} has no code root: set ISF_FACTORIES to its folder`,
		};
	}
	return await new Promise<PassResult>((resolve) => {
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const settle = (result: PassResult): void => {
			if (settled) return;
			settled = true;
			if (timer !== undefined) clearTimeout(timer);
			resolve(result);
		};
		const child = spawn(process.env.ISF_PYTHON ?? "python", ["adw_modules/adw_trigger.py", "--once"], {
			cwd: root,
			env: { ...process.env, ADW_QUEUE_DB: factory.queue, ADW_LEDGER_DB: factory.ledger },
			windowsHide: true,
		});
		let output = "";
		child.stdout?.on("data", (chunk) => {
			output += String(chunk);
		});
		child.stderr?.on("data", (chunk) => {
			output += String(chunk);
		});
		child.on("error", (error) => {
			settle({ started: false, finished: false, code: null, output: error.message });
		});
		child.on("close", (code) => {
			settle({ started: true, finished: true, code, output: output.trim().slice(0, OUTPUT_MAX) });
		});
		timer = setTimeout(() => {
			child.unref();
			settle({ started: true, finished: false, code: null, output: output.trim().slice(0, OUTPUT_MAX) });
		}, waitMs);
	});
}
