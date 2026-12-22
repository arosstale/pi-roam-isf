// The texts: every language has the same keys, and the counting texts read right.
import assert from "node:assert/strict";
import { it } from "node:test";
import { catalogs, messages } from "../messages.ts";

it("gives every language the same keys", () => {
	const languages = Object.keys(catalogs) as (keyof typeof catalogs)[];
	const english = Object.keys(catalogs.en).sort();
	for (const language of languages) {
		assert.deepEqual(Object.keys(catalogs[language]).sort(), english, `the keys of ${language}`);
	}
	assert.equal(messages.namespace, "artale.isf");
});

it("counts one and many", () => {
	assert.equal(catalogs.en.awaiting(1), "1 awaiting approval");
	assert.equal(catalogs.en.awaiting(3), "3 awaiting approval");
	assert.equal(catalogs.en.runs(1), "1 run");
	assert.equal(catalogs.en.runs(2), "2 runs");
});
