// A person's decision runs the factory's own trigger: the arguments it passes, and a real script run in the factory's
// folder with the factory's databases in the environment.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { decide, decideArgs } from "../decide.ts";

let dir: string | undefined;
afterEach(() => {
	if (dir !== undefined) {
		rmSync(dir, { recursive: true, force: true });
		dir = undefined;
	}
});

/** A factory root whose trigger prints its arguments and the databases it was given, as JSON, and exits `code`. */
function fakeFactory(code = 0): string {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	mkdirSync(join(dir, "adw_modules"));
	writeFileSync(
		join(dir, "adw_modules", "adw_trigger.py"),
		[
			"import json, os, sys",
			'print(json.dumps({"args": sys.argv[1:], "queue": os.environ.get("ADW_QUEUE_DB"), "ledger": os.environ.get("ADW_LEDGER_DB")}))',
			`sys.exit(${code})`,
		].join("\n"),
	);
	return dir;
}

it("passes the trigger the decision, the item and the approver", () => {
	assert.deepEqual(decideArgs("approve", 7, "Artale"), [
		"adw_modules/adw_trigger.py",
		"--approve",
		"7",
		"--approver",
		"Artale",
	]);
	assert.deepEqual(decideArgs("reject", 8, "Artale", "not now"), [
		"adw_modules/adw_trigger.py",
		"--reject",
		"8",
		"--approver",
		"Artale",
		"--note",
		"not now",
	]);
	assert.deepEqual(decideArgs("approve", 8, "Artale", "ignored"), [
		"adw_modules/adw_trigger.py",
		"--approve",
		"8",
		"--approver",
		"Artale",
	]);
});

it("runs the factory's own trigger in its folder with its databases", async () => {
	const root = fakeFactory();
	const result = await decide(
		{ name: "f", root, queue: "/q/queue.db", ledger: "/q/ledger.db" },
		"approve",
		7,
		"Artale",
	);
	assert.equal(result.ok, true);
	assert.equal(result.code, 0);
	const printed = JSON.parse(result.output) as { args: string[]; queue: string; ledger: string };
	assert.deepEqual(printed.args, ["--approve", "7", "--approver", "Artale"]);
	assert.equal(printed.queue, "/q/queue.db");
	assert.equal(printed.ledger, "/q/ledger.db");
});

it("tells a failing trigger's exit code and output", async () => {
	const root = fakeFactory(3);
	const result = await decide({ name: "f", root, queue: "q", ledger: "l" }, "reject", 9, "Artale", "no");
	assert.equal(result.ok, false);
	assert.equal(result.code, 3);
	assert.match(result.output, /--reject/);
	assert.match(result.output, /--note/);
});

it("refuses a factory with no code root, without running anything", async () => {
	const result = await decide({ name: "default", root: null, queue: "q", ledger: "l" }, "approve", 1, "Artale");
	assert.equal(result.ok, false);
	assert.equal(result.code, null);
	assert.match(result.output, /ISF_FACTORIES/);
});
