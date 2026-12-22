## [0.1.0]

### Added

- A **Factory** group in the coding app's rail (Projects tab): what awaits approval, how many work items the queue
  holds, how many runs the ledger recorded and shipped, and what they cost.
- `GET /x/artale.isf/state`: the factory's state read read-only from its own SQLite databases (`ADW_QUEUE_DB` /
  `ADW_LEDGER_DB`, else `~/.dpi/adw_queue.db` / `~/.dpi/adw_ledger.db`), a missing or unreadable database reported as a
  problem rather than an empty factory.
- Texts in English and German.
