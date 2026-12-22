// The near loop run now: the factory's own trigger, one pass (`--once`), in the factory's folder with its databases; a
// pass that finishes within the wait says its code, one still running says it started.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { runPass } from "../pass.ts";

let dir: string | undefined;
afterEach(() => {
	if (dir !== undefined) {
		rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
		dir = undefined;
	}
});

/** A factory root whose `adw_trigger.py` runs `script`. */
function fakeFactory(script: string[]): string {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	mkdirSync(join(dir, "adw_modules"));
	writeFileSync(join(dir, "adw_modules", "adw_trigger.py"), script.join("\n"));
	return dir;
}

it("runs the factory's own trigger for one pass, in its folder with its databases", async () => {
	const root = fakeFactory([
		"import json, os, sys",
		"print(json.dumps({'argv': sys.argv[1:], 'queue': os.environ.get('ADW_QUEUE_DB')}))",
		"sys.exit(0)",
	]);
	const result = await runPass({ name: "f", root, queue: "/q/queue.db", ledger: "/q/ledger.db" });
	assert.equal(result.started, true);
	assert.equal(result.finished, true);
	assert.equal(result.code, 0);
	const printed = JSON.parse(result.output) as { argv: string[]; queue: string };
	assert.deepEqual(printed.argv, ["--once"]);
	assert.equal(printed.queue, "/q/queue.db");
});

it("tells a pass that failed, with its exit code and output", async () => {
	const root = fakeFactory(["import sys", "print('boom')", "sys.exit(1)"]);
	const result = await runPass({ name: "f", root, queue: "q", ledger: "l" });
	assert.equal(result.finished, true);
	assert.equal(result.code, 1);
	assert.match(result.output, /boom/);
});

it("says a pass is still running when it outlives the wait", async () => {
	const root = fakeFactory(["import time", "time.sleep(0.5)", "print('late')"]);
	const result = await runPass({ name: "f", root, queue: "q", ledger: "l" }, 50);
	assert.equal(result.started, true);
	assert.equal(result.finished, false);
	assert.equal(result.code, null);
	// Let the pass finish before the folder is removed: Windows holds it while the child runs.
	await new Promise((resolve) => setTimeout(resolve, 900));
});

it("refuses a factory with no code root, without running anything", async () => {
	const result = await runPass({ name: "default", root: null, queue: "q", ledger: "l" });
	assert.equal(result.started, false);
	assert.match(result.output, /ISF_FACTORIES/);
});
