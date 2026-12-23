// The manifest rules `pi-roam plugin check` reads (docs/writing-plugins.md steps 1 and 8), checked where that command
// cannot run (it stages a plugin by symlink, which Windows refuses): `plugin.json` against the schema the installed
// Pi Roam ships, and the package beside it.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(HERE, "plugin.json"), "utf8")) as Record<string, unknown>;
const packageJson = JSON.parse(readFileSync(join(HERE, "package.json"), "utf8")) as {
	type?: string;
	version?: string;
	exports?: Record<string, string>;
	dependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
};

/** The installed Pi Roam's package folder: found from its entry point, whose exports map does not name schemas/. */
function piRoamRoot(): string {
	let at = dirname(fileURLToPath(import.meta.resolve("@earendil-works/pi-roam/v1")));
	for (let step = 0; step < 12; step += 1) {
		const manifestPath = join(at, "package.json");
		if (existsSync(manifestPath)) {
			const found = JSON.parse(readFileSync(manifestPath, "utf8")) as { name?: string };
			if (found.name === "@earendil-works/pi-roam") return at;
		}
		at = dirname(at);
	}
	throw new Error("the installed @earendil-works/pi-roam package was not found");
}

/** Pi Roam's plugin manifest schema, as the installed package ships it. */
function manifestSchema(): Record<string, unknown> {
	return JSON.parse(readFileSync(join(piRoamRoot(), "schemas", "pi-roam-plugin.schema.json"), "utf8")) as Record<
		string,
		unknown
	>;
}

/** The subset of JSON Schema this manifest uses: type, required, properties, additionalProperties, pattern, lengths,
 * enum, items, uniqueItems — read from the schema, never copied out of it. */
function problems(schema: Record<string, unknown>, value: unknown, at = "$"): string[] {
	const out: string[] = [];
	const type = schema.type;
	if (type === "object") {
		if (typeof value !== "object" || value === null || Array.isArray(value)) return [`${at}: must be an object`];
		const record = value as Record<string, unknown>;
		for (const key of (schema.required as string[] | undefined) ?? []) {
			if (!(key in record)) out.push(`${at}: ${key} is required`);
		}
		const properties = (schema.properties as Record<string, Record<string, unknown>> | undefined) ?? {};
		for (const key of Object.keys(record)) {
			if (!(key in properties) && schema.additionalProperties === false) out.push(`${at}: ${key} is not allowed`);
		}
		for (const [key, child] of Object.entries(properties)) {
			if (key in record) out.push(...problems(child, record[key], `${at}.${key}`));
		}
	} else if (type === "array") {
		if (!Array.isArray(value)) return [`${at}: must be an array`];
		if (schema.uniqueItems === true) {
			const seen = new Set(value.map((each) => JSON.stringify(each)));
			if (seen.size !== value.length) out.push(`${at}: must hold unique items`);
		}
		const items = schema.items as Record<string, unknown> | undefined;
		if (items !== undefined) {
			for (const [index, each] of value.entries()) out.push(...problems(items, each, `${at}[${index}]`));
		}
	} else if (type === "string") {
		if (typeof value !== "string") return [`${at}: must be a string`];
		if (typeof schema.minLength === "number" && value.length < schema.minLength) {
			out.push(`${at}: shorter than ${schema.minLength}`);
		}
		if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
			out.push(`${at}: longer than ${schema.maxLength}`);
		}
		if (typeof schema.pattern === "string" && !new RegExp(schema.pattern).test(value)) {
			out.push(`${at}: does not match ${schema.pattern}`);
		}
	}
	if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
		out.push(`${at}: must be one of ${schema.enum.join(", ")}`);
	}
	return out;
}

it("plugin.json is valid against Pi Roam's plugin manifest schema", () => {
	assert.deepEqual(problems(manifestSchema(), manifest), []);
});

it("the schema check refuses a name it does not allow, an unknown field, a wrong type and an unknown icon", () => {
	const schema = manifestSchema();
	assert.ok(problems(schema, { ...manifest, name: "mcp.isf" }).length > 0);
	assert.ok(problems(schema, { ...manifest, name: "pi" }).length > 0);
	assert.ok(problems(schema, { ...manifest, name: "Bad_Name" }).length > 0);
	assert.ok(problems(schema, { ...manifest, oops: 1 }).length > 0);
	assert.ok(problems(schema, { ...manifest, title: 7 }).length > 0);
	assert.ok(problems(schema, { ...manifest, icon: "nope" }).length > 0);
	assert.ok(problems(schema, { ...manifest, title: "   " }).length > 0);
});

it("the package agrees with the manifest, as the sharing rules require", () => {
	assert.equal(packageJson.version, manifest.version);
	assert.equal(packageJson.type, "module");
	assert.deepEqual(packageJson.exports, { "./contract": "./contract.ts" });
	assert.equal(packageJson.dependencies, undefined);
	assert.match(packageJson.peerDependencies?.["@earendil-works/pi-roam"] ?? "", /^\^1\.11\./);
	assert.equal(packageJson.devDependencies?.["@earendil-works/pi-roam"], "1.11.0");
	assert.equal(packageJson.devDependencies?.react, undefined);
	assert.equal(packageJson.devDependencies?.["@earendil-works/elanor-react"], undefined);
});

it("the CHANGELOG has a heading for the manifest's version", () => {
	const changelog = readFileSync(join(HERE, "CHANGELOG.md"), "utf8");
	assert.ok(changelog.includes(`## [${String(manifest.version)}]`), `CHANGELOG has ## [${String(manifest.version)}]`);
});
