// A person's request for new work, queued through the factory's own `adw_queue.enqueue`: the same call the factory's
// intake and its webhook make. Nothing here writes the queue itself.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { QueueResult } from "./contract.ts";
import type { FactoryRef } from "./state.ts";

/** How long the enqueue may run before it is stopped, in milliseconds. */
export const QUEUE_TIMEOUT_MS = 30_000;

/** How much of what the command printed is kept as the answer. */
const OUTPUT_MAX = 4000;

/** The arguments that call the factory's own queue: the database, the request id, the title and the body. */
export function enqueueArgs(queue: string, requestId: string, title: string, body: string): string[] {
	const program = [
		"import json, sys",
		"from adw_modules import adw_queue",
		"item = adw_queue.enqueue(sys.argv[1], sys.argv[2], source='manual', title=sys.argv[3], body=sys.argv[4])",
		"print(json.dumps({'id': item['id'], 'status': item['status'], 'requestId': item['request_id']}))",
	].join("\n");
	return ["-c", program, queue, requestId, title, body];
}

/** The last JSON object a command printed, when it printed one after noise. */
function printedJson(output: string): Record<string, unknown> | undefined {
	const lines = output
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.startsWith("{"));
	const last = lines[lines.length - 1];
	if (last === undefined) return undefined;
	try {
		const value: unknown = JSON.parse(last);
		return typeof value === "object" && value !== null && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}

/** Queues `title` and `body` as new work in `factory`, as the factory's own queue takes it. */
export async function queueWork(
	factory: FactoryRef,
	title: string,
	body: string,
	requestId?: string,
): Promise<QueueResult> {
	const root = factory.root;
	if (root === null) {
		return {
			ok: false,
			id: null,
			status: null,
			requestId: null,
			code: null,
			output: `factory ${factory.name} has no code root: set ISF_FACTORIES to its folder`,
		};
	}
	const rid = requestId ?? `manual-${randomUUID()}`;
	return await new Promise<QueueResult>((resolve) => {
		let settled = false;
		const answer = (result: QueueResult): void => {
			if (settled) return;
			settled = true;
			resolve(result);
		};
		const child = spawn(process.env.ISF_PYTHON ?? "python", enqueueArgs(factory.queue, rid, title, body), {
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
		}, QUEUE_TIMEOUT_MS);
		child.stdout?.on("data", (chunk) => {
			output += String(chunk);
		});
		child.stderr?.on("data", (chunk) => {
			output += String(chunk);
		});
		child.on("error", (error) => {
			clearTimeout(timer);
			answer({ ok: false, id: null, status: null, requestId: null, code: null, output: error.message });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			const trimmed = output.trim().slice(0, OUTPUT_MAX);
			const item = code === 0 ? printedJson(trimmed) : undefined;
			const id = item !== undefined && typeof item.id === "number" ? item.id : null;
			answer({
				ok: code === 0 && id !== null,
				id,
				status: typeof item?.status === "string" ? item.status : null,
				requestId: typeof item?.requestId === "string" ? item.requestId : null,
				code,
				output: trimmed,
			});
		});
	});
}
