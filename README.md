# Infinite Software Factory (`artale.isf`)

The factory's queue and ledger, in Pi Roam's coding rail.

It adds a **Factory** group to the coding app's rail (the **Projects** tab) with what the factory holds right now:

- how many work items await a person's approval, and their titles (newest first, up to five)
- how many work items the queue holds in all
- how many runs the ledger recorded, how many shipped, and what they cost

The rail reads the factory's own databases read-only: `ADW_QUEUE_DB` / `ADW_LEDGER_DB` when set, else
`~/.dpi/adw_queue.db` and `~/.dpi/adw_ledger.db`. A database that is missing or cannot be read is reported, never drawn as
an empty factory. The state is answered as JSON at `GET /x/artale.isf/state`, which reads one sign-in bearer (the page's
own) like every other plugin route.

## Install

Copy this repository into the Pi's `plugins/` folder (`pi-roam paths` says where) and then `pi-roam apply`.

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

`npm test`: `state.test.ts` (the read), `admission.test.ts` (who may read: the owner alone, with a stub context) and
`route.test.ts` (the real server in-process: owner 200, another person 403, no sign-in 401 — skipped on Windows, whose
test server stages a plugin by symlink). `npm run test:page`: `section.test.tsx` on page stand-ins — the group's lines,
and "unavailable" when the route refuses or the databases are unreadable.
