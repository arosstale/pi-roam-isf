// The factories' state on the server, and a person's decision on an item awaiting approval: read per request, answered
// as JSON at the plugin's routes, to the owner alone.
import { type Ctx, defineFacet, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { callerKey, Http, type HttpRequest, type HttpResponse, OwnerAccess } from "@earendil-works/pi-roam/v1/server";
import { DECIDE_ROUTE, type Decision, PASS_ROUTE, QUEUE_ROUTE, STATE_ROUTE } from "./contract.ts";
import { decide } from "./decide.ts";
import { runPass } from "./pass.ts";
import { queueWork } from "./queue.ts";
import { factories, readState } from "./state.ts";

/** The refusal of a caller without the owner flag: the factories' queues and spend are the owner's. */
const NOT_OWNER = { kind: "error", status: 403, message: "artale.isf: the factories' state is the owner's" } as const;

/** The longest note a reject may carry. */
const NOTE_MAX = 500;

/** The longest title and body new work may carry. */
const TITLE_MAX = 200;
const BODY_MAX = 4000;

/** Whether this caller may read the state and decide: a person with the owner flag, read live from the things store. */
export async function mayReadState(ctx: Ctx): Promise<boolean> {
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	if (principal === undefined || principal.kind !== "person") return false;
	const access = await ctx.get(OwnerAccess, { callerKey: callerKey(principal) });
	return await until(access.owner, () => true, ctx);
}

/** A body that is no decision: 400, and what was wrong with it. */
function bad(message: string): HttpResponse {
	return { kind: "error", status: 400, message: `artale.isf: ${message}` };
}

/** A person's approve or reject: the body is `{ factory, id, decision, note? }`, and the factory runs its own trigger. */
async function decideRequest(request: HttpRequest, ctx: Ctx): Promise<HttpResponse> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return bad("the body must be JSON");
	}
	if (typeof body !== "object" || body === null || Array.isArray(body)) return bad("the body must be an object");
	const { factory: name, id, decision, note } = body as Record<string, unknown>;
	if (typeof name !== "string" || name.length === 0) return bad("factory must be a name");
	if (typeof id !== "number" || !Number.isInteger(id) || id < 1) return bad("id must be a positive integer");
	if (decision !== "approve" && decision !== "reject") return bad("decision must be approve or reject");
	if (note !== undefined && (typeof note !== "string" || note.length > NOTE_MAX)) {
		return bad(`note must be at most ${NOTE_MAX} characters`);
	}
	const factory = factories(process.env).find((candidate) => candidate.name === name);
	if (factory === undefined) return { kind: "error", status: 404, message: `artale.isf: no factory named ${name}` };
	if (factory.root === null) {
		return {
			kind: "error",
			status: 409,
			message: `artale.isf: factory ${name} has no code root: set ISF_FACTORIES to its folder`,
		};
	}
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	const approver = principal !== undefined && principal.kind === "person" ? principal.name : "pi-roam";
	const result = await decide(factory, decision as Decision, id, approver, note as string | undefined);
	return { kind: "json", value: result };
}

/** A person's request for new work: the body is `{ factory, title, body? }`, and the factory's own queue takes it. */
async function queueRequest(request: HttpRequest): Promise<HttpResponse> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return bad("the body must be JSON");
	}
	if (typeof body !== "object" || body === null || Array.isArray(body)) return bad("the body must be an object");
	const { factory: name, title, body: text } = body as Record<string, unknown>;
	if (typeof name !== "string" || name.length === 0) return bad("factory must be a name");
	if (typeof title !== "string" || title.trim().length === 0) return bad("title must be a non-empty string");
	if (title.length > TITLE_MAX) return bad(`title must be at most ${TITLE_MAX} characters`);
	if (text !== undefined && (typeof text !== "string" || text.length > BODY_MAX)) {
		return bad(`body must be at most ${BODY_MAX} characters`);
	}
	const factory = factories(process.env).find((candidate) => candidate.name === name);
	if (factory === undefined) return { kind: "error", status: 404, message: `artale.isf: no factory named ${name}` };
	if (factory.root === null) {
		return {
			kind: "error",
			status: 409,
			message: `artale.isf: factory ${name} has no code root: set ISF_FACTORIES to its folder`,
		};
	}
	return { kind: "json", value: await queueWork(factory, title.trim(), text ?? "") };
}

/** A person's "run a pass now": the body is `{ factory }`, and the factory's own trigger runs one pass. */
async function passRequest(request: HttpRequest): Promise<HttpResponse> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return bad("the body must be JSON");
	}
	if (typeof body !== "object" || body === null || Array.isArray(body)) return bad("the body must be an object");
	const { factory: name } = body as Record<string, unknown>;
	if (typeof name !== "string" || name.length === 0) return bad("factory must be a name");
	const factory = factories(process.env).find((candidate) => candidate.name === name);
	if (factory === undefined) return { kind: "error", status: 404, message: `artale.isf: no factory named ${name}` };
	if (factory.root === null) {
		return {
			kind: "error",
			status: 409,
			message: `artale.isf: factory ${name} has no code root: set ISF_FACTORIES to its folder`,
		};
	}
	return { kind: "json", value: await runPass(factory) };
}

export default defineFacet((_host, self) => {
	self.contribute(Http, {
		routes: {
			[`GET ${STATE_ROUTE}`]: async (_request, ctx) => {
				if (!(await mayReadState(ctx))) return NOT_OWNER;
				return { kind: "json", value: readState() };
			},
			[`POST ${DECIDE_ROUTE}`]: async (request, ctx) => {
				if (!(await mayReadState(ctx))) return NOT_OWNER;
				return await decideRequest(request, ctx);
			},
			[`POST ${QUEUE_ROUTE}`]: async (request, ctx) => {
				if (!(await mayReadState(ctx))) return NOT_OWNER;
				return await queueRequest(request);
			},
			[`POST ${PASS_ROUTE}`]: async (request, ctx) => {
				if (!(await mayReadState(ctx))) return NOT_OWNER;
				return await passRequest(request);
			},
		},
	});
});
