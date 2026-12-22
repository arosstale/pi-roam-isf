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
