// A person's decision, run through the factory's own trigger: the same CLI an operator's terminal runs
// (`adw_trigger.py --approve <id> --approver <name>`), in the factory's own folder, with the factory's own databases in
// the environment. Nothing here decides anything itself: the factory does, and its exit code and output are the answer.
import { spawn } from "node:child_process";
import type { Decision, DecisionResult } from "./contract.ts";
import type { FactoryRef } from "./state.ts";

/** How long a decision's command may run before it is stopped, in milliseconds. */
export const DECIDE_TIMEOUT_MS = 120_000;

/** How much of what the command printed is kept as the answer. */
const OUTPUT_MAX = 4000;

/** The arguments `adw_trigger.py` takes for a decision on item `id`. */
export function decideArgs(decision: Decision, id: number, approver: string, note?: string): string[] {
	const args = [
		"adw_modules/adw_trigger.py",
		decision === "approve" ? "--approve" : "--reject",
		String(id),
		"--approver",
		approver,
	];
	if (decision === "reject" && note !== undefined && note.length > 0) args.push("--note", note);
	return args;
}

/** Runs the factory's own trigger for `decision` on item `id`, in the factory's folder with its databases. */
export async function decide(
	factory: FactoryRef,
	decision: Decision,
	id: number,
	approver: string,
	note?: string,
): Promise<DecisionResult> {
	const root = factory.root;
	if (root === null) {
		return {
			decision,
			id,
			ok: false,
			code: null,
			output: `factory ${factory.name} has no code root: set ISF_FACTORIES to its folder`,
		};
	}
	const args = decideArgs(decision, id, approver, note);
	return await new Promise<DecisionResult>((resolve) => {
		let settled = false;
		const answer = (result: DecisionResult): void => {
			if (settled) return;
			settled = true;
			resolve(result);
		};
		const child = spawn(process.env.ISF_PYTHON ?? "python", args, {
			cwd: root,
			env: { ...process.env, ADW_QUEUE_DB: factory.queue, ADW_LEDGER_DB: factory.ledger },
			windowsHide: true,
		});
		let output = "";
		const timer = setTimeout(() => {
			try {
				child.kill();
			} catch {
				// It is gone already.
			}
		}, DECIDE_TIMEOUT_MS);
		child.stdout?.on("data", (chunk) => {
			output += String(chunk);
		});
		child.stderr?.on("data", (chunk) => {
			output += String(chunk);
		});
		child.on("error", (error) => {
			clearTimeout(timer);
			answer({ decision, id, ok: false, code: null, output: error.message });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			answer({ decision, id, ok: code === 0, code, output: output.trim().slice(0, OUTPUT_MAX) });
		});
	});
}
