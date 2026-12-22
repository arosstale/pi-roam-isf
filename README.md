# Infinite Software Factory (`artale.isf`)

The factories' queues and ledgers, in Pi Roam's coding rail — and a person's approve or reject where the factory's
code is known.

It adds a **Factory** group to the coding app's rail (the **Projects** tab) with, for each factory:

- how many work items await a person's approval, and their titles (newest first, up to five)
- **Approve** and **Reject** on each awaiting item, where the factory's code root is known (below)
- how many work items the queue holds in all
- how many runs the ledger recorded, how many shipped, and what they cost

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

## Install

Copy this repository into the Pi's `plugins/` folder (`pi-roam paths` says where) and then `pi-roam apply`; start the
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

`npm test`: `state.test.ts` (the read, and where names and databases come from), `admission.test.ts` (who may read and
decide: the owner alone, with a stub context), `decide.test.ts` (the trigger's arguments, and a real script run in the
factory's folder) and `route.test.ts` (the real server in-process: owner 200, another person 403, no sign-in 401, a
malformed decision 400, a factory with no code root 409 — skipped on Windows, whose test server stages a plugin by
symlink). `npm run test:page`: `section.test.tsx` on page stand-ins — the group's lines, Approve and Reject posting
their decision and reading the state again, and "unavailable" when the route refuses or the databases are unreadable.
