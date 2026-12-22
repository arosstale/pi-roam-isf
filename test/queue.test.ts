// New work queued through the factory's own `adw_queue.enqueue`: the arguments it passes, and a real script run in
// the factory's folder with the factory's databases in the environment.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { enqueueArgs, queueWork } from "../queue.ts";

let dir: string | undefined;
afterEach(() => {
	if (dir !== undefined) {
		rmSync(dir, { recursive: true, force: true });
		dir = undefined;
	}
});

/** A factory root whose `adw_queue.enqueue` prints one item's JSON and what it was given, and exits `code`. */
function fakeFactory(code = 0): string {
	dir = mkdtempSync(join(tmpdir(), "isf-"));
	mkdirSync(join(dir, "adw_modules"));
	writeFileSync(
		join(dir, "adw_modules", "adw_queue.py"),
		[
			"import json, os, sys",
			"db, request_id, title, body = sys.argv[1:5]",
			'print(json.dumps({"id": 42, "status": "queued", "requestId": request_id}))',
			'print("call db=" + db + " title=" + title + " body=" + body + " env=" + str(os.environ.get("ADW_QUEUE_DB")))',
			code === 0 ? "sys.exit(0)" : "print('refused', file=sys.stderr)",
			`sys.exit(${code})`,
		].join("\n"),
	);
	return dir;
}

it("passes the factory's queue the database, the request id, the title and the body", () => {
	const args = enqueueArgs("/q/queue.db", "manual-1", "Add a feature", "the details");
	assert.equal(args[0], "-c");
	assert.match(args[1] ?? "", /from adw_modules import adw_queue/);
	assert.match(args[1] ?? "", /adw_queue\.enqueue/);
	assert.deepEqual(args.slice(2), ["/q/queue.db", "manual-1", "Add a feature", "the details"]);
});

it("queues through the factory's own adw_queue in its folder with its databases", async () => {
	const root = fakeFactory();
	const result = await queueWork(
		{ name: "f", root, queue: "/q/queue.db", ledger: "/q/ledger.db" },
		"Add a feature",
		"the details",
		"manual-1",
	);
	assert.equal(result.ok, true);
	assert.equal(result.id, 42);
	assert.equal(result.status, "queued");
	assert.equal(result.requestId, "manual-1");
	assert.equal(result.code, 0);
	assert.match(result.output, /call db=\/q\/queue\.db title=Add a feature body=the details env=\/q\/queue\.db/);
});

it("names its own request id when the caller gives none", async () => {
	const root = fakeFactory();
	const result = await queueWork({ name: "f", root, queue: "q", ledger: "l" }, "Add a feature", "");
	assert.equal(result.ok, true);
	assert.match(result.requestId ?? "", /^manual-[0-9a-f-]{36}$/);
});

it("tells a refused enqueue, with its exit code and output", async () => {
	const root = fakeFactory(2);
	const result = await queueWork({ name: "f", root, queue: "q", ledger: "l" }, "Add a feature", "", "req-2");
	assert.equal(result.ok, false);
	assert.equal(result.id, null);
	assert.equal(result.code, 2);
	assert.match(result.output, /refused/);
});

it("refuses a factory with no code root, without running anything", async () => {
	const result = await queueWork({ name: "default", root: null, queue: "q", ledger: "l" }, "Add a feature", "");
	assert.equal(result.ok, false);
	assert.equal(result.code, null);
	assert.match(result.output, /ISF_FACTORIES/);
});
