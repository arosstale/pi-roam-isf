## [0.7.0]

### Added

- The running items: `queue.running` (the items a worker holds now, up to five) and a `running: <title>` line in the rail.

## [0.6.0]

### Added

- A note on reject: an input beside Approve and Reject; a reject with a note passes it to the factory's
  `adw_trigger.py --reject <id> --note <text>`.
- `docs/CONTRACT.md`: the Pi Roam plugin contract on one page — the rules from `apps/roam/docs` and the shipped
  manifest schema, and this repo's conformance mapped to its files and tests.

## [0.5.0]

### Added

- The rail's readout is complete: the queue's other statuses (a `failed 372 · rejected 1 · approved 1` line), the
  ledger's last run (its outcome and when), and the policy's `may` list ("unattended: run_tests, build, …").

## [0.4.0]

### Added

- Both loops in the rail, read from the factory's own config, queue database and policy:
  - the **near loop**: `trigger.enabled`, `trigger.every_minutes`, the trigger's last pass and count (the queue's
    `tool_usage` record) and the outage breaker's state;
  - **out of the loop**: `auto_deploy.enabled`, `auto_deploy.max_per_day` and the policy's `out_of_loop` contract
    (`requires_human` and the rest); no policy is shown as "nothing unattended".
- **Run a pass** where a factory's code root is known: `POST /x/artale.isf/pass` runs the factory's own
  `adw_trigger.py --once` (the same command its scheduled task runs); the answer says whether it finished within the
  wait or is still running.

### Changed

- `GET /x/artale.isf/state` answers `{ readAt, factories: [...] }` with each factory's `nearLoop` and `outOfLoop`, and
  `tsf.config.yaml` is read by its indentation (nested settings such as `trigger.enabled`).

## [0.3.0]

### Added

- Queue new work from the rail where a factory's code root is known: a title field and **Queue work**.
  `POST /x/artale.isf/queue` calls the factory's own `adw_queue.enqueue(..., source="manual")` in its folder with its
  databases and answers the item's id and status.

## [0.2.0]

### Added

- Many factories: `ISF_FACTORIES` (folders, by the platform's path delimiter). Each folder's `tsf.config.yaml` names
  the factory (`name`) and its databases (`queue_db`, `ledger`, relative to the file); unset, one `default` factory on
  `ADW_QUEUE_DB` / `ADW_LEDGER_DB` or `~/.dpi`'s, with no code root.
- Approve and Reject in the rail, where a factory's code root is known: `POST /x/artale.isf/decide` (owner only) runs
  the factory's own `adw_modules/adw_trigger.py --approve|--reject <id> --approver <owner>` in the factory's folder with
  the factory's databases, and answers its exit code and output.

### Changed

- `GET /x/artale.isf/state` answers `{ readAt, factories: [...] }` (one entry per factory, with its name and root).

## [0.1.0]

### Added

- A **Factory** group in the coding app's rail (Projects tab): what awaits approval, how many work items the queue
  holds, how many runs the ledger recorded and shipped, and what they cost.
- `GET /x/artale.isf/state`: the factory's state read read-only from its own SQLite databases (`ADW_QUEUE_DB` /
  `ADW_LEDGER_DB`, else `~/.dpi/adw_queue.db` / `~/.dpi/adw_ledger.db`), a missing or unreadable database reported as a
  problem rather than an empty factory.
- Texts in English and German.
