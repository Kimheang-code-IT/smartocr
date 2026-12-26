# Evidence: job queue and worker loop (D03/D04/D06), 2026-12-23

**Record:** EV-2026-12-23-D03
**Record of work:** `backend/D03-D04-D06-queue-worker-2026-12-23.md`. Code and tests AI-drafted under `DEC-32`.

| Item | Value |
|---|---|
| Where | A Linux x86_64 **copy** of the backend, run by the AI assistant. **Not yet run on the owner's Mac** |
| Code | Base `c5253c1` + the uncommitted `0004` slice + this slice, all uncommitted |
| Python / PostgreSQL | 3.11.18 / 16.16, a disposable loopback database per run, deleted afterwards |
| Command | `python scripts/run_db_tests.py -- -q <test files>` from `backend/` |

| # | Run | Result |
|---|---|---|
| 1 | Copy before this slice and before the `DEC-31` change, full suite | 496 passed |
| 2 | First run of the new tests with the D05 and lifecycle tests | **1 failed**, 96 passed. Cause: Alembic's logging setup switches off existing loggers in the test process, so the log check saw nothing. Test corrected; worker code unchanged |
| 3 | Full suite, in three parallel parts | 20 + 241 + 266 = 527 passed |
| 4 | After the `F-D04-01` fix and its test: full suite in three parallel parts | 30 + 178 + 320 = **528 passed**, 0 failed, 0 skipped |
| 5 | The queue and worker tests again (timing-sensitive) | 30 passed |
| 6 | Unit tests only (`-m "not db"`) | 312 passed, 216 deselected |

To repeat on the Mac: `backend/.venv/bin/python scripts/run_db_tests.py --pg-bin "$HOME/.local/pgsql16/bin" -- -q`. Expected: 528 passed.

## What the tests prove

| Test | Proves |
|---|---|
| `d06_run_01` | 6 workers, 24 jobs: exactly one attempt per job, all completed |
| `d03_db_02` | A second worker skips a locked job without waiting |
| `d03_db_03`, `04` | Retry delay and attempt limit are respected |
| `d04_db_01` | A wrong token, attempt or account cannot renew a lease |
| `d06_run_03` | A job longer than its lease is kept by the heartbeat while another worker tries to take it |
| `d06_proc_01` | A real worker process is killed during a page; another finishes the job; one result set |
| `d06_db_01`, `02` | Expired lease: back to the queue with a delay, or `failed` on the last attempt |
| `d06_db_03`, `d06_run_06` | A late worker writes nothing |
| `d06_run_02` | Temporary failures end in `failed` after 3 attempts |
| `d06_run_04`, `05` | Lost lease or passed deadline stops the work before the next page |
| `d06_proc_02`, `03` | SIGTERM: finishes the current job, takes no new one, does not wait forever |

## Deliberate-bug check

Each change was made alone in a separate copy, and one or more tests failed every time (10 of 10): no `SKIP LOCKED`; retry delay ignored; attempt limit ignored; renewal without the token; renewal without the account; recovery of live leases; last attempt requeued; heartbeat without a deadline; lost lease not reported; no grace-period limit.

**Limitations:** synthetic engine and pages, in-memory storage, one machine, shortened times (lease 1.5 s). Nothing here measures speed. Owner's review pending.
