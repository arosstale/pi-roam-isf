# Infinite Software Factory (`artale.isf`)

The factories' queues and ledgers, in Pi Roam's coding rail — and a person's approve or reject where the factory's
code is known.

It adds a **Factory** group to the coding app's rail (the **Projects** tab) with, for each factory:

- how many work items await a person's approval, and their titles (newest first, up to five)
- **Approve** and **Reject** on each awaiting item, and a title field with **Queue work** for new work, where the
  factory's code root is known (below)
- how many work items the queue holds in all, and the other statuses (the awaiting ones have their own line)
- how many runs the ledger recorded, how many shipped, what they cost, and the last run's outcome and time
- the **near loop**: `trigger.enabled`, `trigger.every_minutes`, when the trigger last passed (the queue's own
  `tool_usage` record), and the outage breaker when it is tripped
- **out of the loop**: `auto_deploy.enabled`, `auto_deploy.max_per_day`, the policy's `out_of_loop` contract (what may
  run unattended — `may` — and who decides what — `requires_human`), and "no policy, nothing unattended" when there is
  no policy file
- **Run a pass** where the factory's code root is known: runs the factory's own `adw_trigger.py --once` now

The rail reads the factories' own databases read-only: a database that is missing or cannot be read is reported, never
drawn as an empty factory.

## Factories

`ISF_FACTORIES` lists factory code folders, separated by the platform's path delimiter (`;` on Windows, `:` elsewhere).
Each folder's `tsf.config.yaml` names it (`name`) and its databases (`queue_db`, `ledger`, relative to the file — the
factory's own, as a mounted factory declares them); whatever it does not name is the environment's, else `~/.dpi`'s.

Unset, `ISF_FACTORIES` means one factory named `default` on `ADW_QUEUE_DB` / `ADW_LEDGER_DB` (else
`~/.dpi/adw_queue.db` / `~/.dpi/adw_ledger.db`). A factory with no code root can be read, never decided on.

## Decisions

`POST /x/artale.isf/decide` takes `{ factory, id, decision: "approve" | "reject", note? }` and runs the factory's own
trigger — the same CLI a terminal runs:

```sh
python adw_modules/adw_trigger.py --approve <id> --approver <owner's name>     # or --reject ... [--note ...]
```

in the factory's folder, with `ADW_QUEUE_DB` / `ADW_LEDGER_DB` set to that factory's databases, and answers its exit
code and output. Nothing here decides anything itself: approve deploys exactly as the CLI does, receipts and all.
`ISF_PYTHON` names the interpreter (`python` by default).

Both routes read the page's own sign-in bearer (`pi.sign-in`) and admit **the owner alone** — the owner flag from the
things store, read live; another signed-in person gets 403.

## New work

`POST /x/artale.isf/queue` takes `{ factory, title, body? }` and calls the factory's own queue — the same call its
intake and webhook make:

```py
adw_queue.enqueue(<the factory's queue>, <request id>, source="manual", title=<title>, body=<body>)
```

as `python -c …` in the factory's folder with that factory's databases, and answers the item's `id`, `status` and
`requestId` (or the exit code and output of the refusal). Title at most 200 characters, body at most 4000. Whether the
item then runs is the factory's own near loop's business, exactly as for any other queued item.

## The near loop and out of the loop

`GET /x/artale.isf/state` carries each factory's `nearLoop` (from `tsf.config.yaml`'s `trigger` block; `tool_usage`'s
`trigger` row and `breaker_state` in the queue database) and `outOfLoop` (`auto_deploy` block; `<root>/policy.json`'s
`out_of_loop`, or `ADW_POLICY_FILE`). The breaker's threshold is `ADW_BREAKER_THRESHOLD`, else 3, as the breaker reads it.

`POST /x/artale.isf/pass` `{ factory }` runs `adw_modules/adw_trigger.py --once` in the factory's folder with its
databases — the same command the scheduled task runs — and answers `{ started, finished, code, output }`: whether it
finished within the wait (3 s) or is still running. The trigger's own `trigger.enabled` switch still decides whether
anything is claimed.

## Install

From GitHub, on a Pi where the documented install works:

```sh
pi-roam plugin install git:github.com/arosstale/pi-roam-isf
```

On Windows that install fails at staging (symlink `EPERM`, ERNDL-1059) — clone instead:

```sh
git clone https://github.com/arosstale/pi-roam-isf <the Pi's plugins folder>/pi-roam-isf
```

(or copy this repository into the Pi's `plugins/` folder — `pi-roam paths` says where), then `pi-roam apply`; start the
Pi with `ISF_FACTORIES` set to the factory folders you want to see and decide on.

`pi-roam plugin install <folder>` and `pi-roam plugin new` stage a folder by symlinking it, which Windows refuses
(`EPERM`, ERNDL-1059); cloning into `plugins/` is the way there for now.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
npm run check:plugin   # `pi-roam plugin check .`; stages a symlink, so not on Windows (ERNDL-1059)
```

`npm test`: `manifest.test.ts` (the manifest against Pi Roam's own plugin manifest schema — the rules `pi-roam plugin
check` reads — plus the package's sharing rules and the CHANGELOG heading), `state.test.ts` (the read, and where names and databases come from), `admission.test.ts` (who may read and
decide: the owner alone, with a stub context), `decide.test.ts` and `queue.test.ts` (the trigger's and the queue's arguments, and real scripts run in the
factory's folder) and `route.test.ts` (the real server in-process: owner 200, another person 403, no sign-in 401, a
malformed decision 400, a factory with no code root 409 — skipped on Windows, whose test server stages a plugin by
symlink). `npm run test:page`: `section.test.tsx` on page stand-ins — the group's lines, Approve and Reject posting
their decision, Queue work posting a title, and the state read again, and "unavailable" when the route refuses or the databases are unreadable.

## Docs

The plugin contract on one page — the rules from the docs and the shipped schema, and this repo's conformance: [docs/CONTRACT.md](docs/CONTRACT.md).

Pi Roam's own docs live in the open monorepo, `apps/roam/docs/`:
[plugins.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/plugins.md) (the contract and manifest),
[writing-plugins.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/writing-plugins.md) (the steps),
[pi-roam.md](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/pi-roam.md) and the rest of
[the docs index](https://github.com/earendil-works/pi/tree/main/apps/roam/docs). This plugin is written against
`@earendil-works/pi-roam` 1.11.0.
