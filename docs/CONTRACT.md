# The Pi Roam plugin contract — one page

For 8GI: what a third-party Pi Roam plugin is and what it must satisfy. Every rule is quoted from Pi Roam 1.11.0's own
docs (`github.com/earendil-works/pi`, `apps/roam/docs/`) or the manifest schema its package ships
(`schemas/pi-roam-plugin.schema.json`). Nothing here is a new rule.

## 1. Identity — `plugin.json` (read without running plugin code, at most 16 KiB)

| field | rule |
| --- | --- |
| `name` | required; a plugin name — dot-separated kebab-case parts starting with a letter (`acme.polls`), ≤ 128; the schema refuses exact `pi` and `mcp*`; `pi.` and `earendil.` are the shipped plugins'. Every name the plugin makes is `<name>.<short>` |
| `version` | required; npm's bound (256); equals `package.json`'s version; `CHANGELOG.md` has `## [<version>]` |
| `title` | required, ≤ 200, not blank |
| `description` | required, one or two sentences, ≤ 600 |
| `icon` | optional; one of Pi Roam's icon names |
| `requires` | optional; the plugins it cannot work without (running code it uses — not a type import); none twice |
| `default` | optional; `"on"` (default) or `"off"` |

Unknown fields are refused (`additionalProperties: false` in the schema); a field past its bound is refused, never cut.
Schema: `https://pi.dev/schemas/pi-roam-plugin.schema.json`.

## 2. Package and sharing — `package.json`

- `"type": "module"`, source only, no build; `exports` names contracts only (`"./contract": "./contract.ts"`), never an
  `own*.ts`.
- `@earendil-works/pi-roam` is a peer (`^` the version tested) and a devDependency (exact), never in `dependencies`;
  never react, react-dom, elanor or other host packages — the running Pi's are the ones the plugin gets.
- Publish on npm as source; install with `pi-roam plugin install npm:<name>` or the **Plugins** page. A pinned source
  pins the package only.
- `README.md` (`# Title` + a paragraph) and `CHANGELOG.md` (`## [x.y.z]` headings) are part of the plugin; `docs/<topic>.md`
  optional.

## 3. Facets and names

- `plugin.ts`: `export const xPlugin = plugin("<name>")` — the maker of every name it declares; `plugin()` throws for an
  invalid or taken name.
- `contract.ts` (data only, every host) · `contract.server.ts` / `.worker.ts` / `.web.ts` · `own*.ts` (private) ·
  `messages.ts` (every text a person reads, English and German) · `server.ts` (runs once per Pi, as trusted code) ·
  `worker.ts` (per session, as its agent) · `web.tsx` (per tab, as the person).
- Views are `<name>.<short>`, at most 256 characters.

## 4. Permissions and data

- The things layer: roles `viewer < participant < editor < admin` × ticks; **a refused caller learns nothing about the
  target** (`things.md`). Owner-only objects declare `admission: obj({})` and are served with `admitOwner` (the owner
  flag, read live from the things store).
- Routes live at `/x/<name>/<path>`; **deny by default** — a route without `public` answers 401 to a principal no
  authenticator recognised. Routes carry bytes a browser reads or writes directly; everything else is a member.
- One owner per datum, written only through it; no hidden caps (a list is `self.list` with `more`; a set deciding access
  is read whole or fails closed).
- Stored data changes only by a version and a migration, with a test that opens the old store.
- Secrets never reach an error, a log or a state. Refusals are thrown inside the write's transaction with a message for
  people; `reportError` / `reportWarning` for what nobody awaits.
- An absence is said as absence: unavailable is never drawn as zero ("an error that looks like 'no work' is an error").

## 5. Tests and checks

- One test file per source file: `kindServer` (a kind's server), page stand-ins (`/v1/testing/page`, `*.test.tsx`),
  `testServer` / `testHarness` / `openPage` (end to end).
- `npm run check` = `tsc` + Biome (Pi Roam's own plugin rules); `pi-roam plugin check .` reads the files for steps 1
  and 8 of `writing-plugins.md`.
- That check's manifest half is reproducible without the command: validate `plugin.json` against the shipped schema.
  This repo's `test/manifest.test.ts` does, with the subset the schema uses (`type`, `required`, `properties`,
  `additionalProperties`, `pattern`, lengths, `enum`, `items`, `uniqueItems`), read from the schema itself.

## 6. Trust

- Pi CLI extensions: "same OS permissions … load only from sources you trust" (`packages/coding-agent/docs/extensions.md`).
  A Pi Roam plugin is the same question and a sharper one: `server.ts` runs once per Pi as trusted code, `web.tsx` as
  the signed-in person, `worker.ts` as the session's agent.
- This repo is written against `@earendil-works/pi-roam` 1.11.0 (peer `^1.11.0`, dev pinned `1.11.0`).

## 7. Conformance — `artale.isf` 0.7.0

| rule | where |
| --- | --- |
| manifest valid against the schema; version = package version; CHANGELOG heading; `exports` contract only; peer/dev pins; no runtime deps | `test/manifest.test.ts` |
| names `artale.isf.*`; no kind — routes and a coding-rail section only | `plugin.ts`, `contract.ts` |
| every route (`GET state`, `POST decide|queue|pass`) owner-only, denied by default (401 anonymous, 403 a signed-in non-owner) | `server.ts` (`mayReadState`), `test/admission.test.ts`, `test/route.test.ts` |
| absence is said: missing database → `problems` + "unavailable"; no policy → "nothing unattended" | `state.ts`, `test/state.test.ts`, `test/section.test.tsx` |
| nothing writes the factory's stores directly: every action runs the factory's own CLI (`adw_trigger`, `adw_queue.enqueue`) | `decide.ts`, `pass.ts`, `queue.ts`, their tests |
| texts in English and German, same keys | `messages.ts`, `test/messages.test.ts` |
| one test file per source file; page tests on stand-ins | `test/*.test.ts(x)` |
| no stored data of its own (no kind, no store) — nothing to migrate | — |

Sources: [plugins.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/plugins.md) ·
[writing-plugins.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/writing-plugins.md) ·
[things.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/things.md) ·
[testing.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/testing.md) ·
[docs index](https://github.com/earendil-works/pi/tree/main/apps/roam/docs) ·
[extensions.md](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md)
