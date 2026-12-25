# Evidence: storage delete and clean-up list (C02/C06), 2026-12-25

**Record:** EV-2026-12-25-C06
**Record of work:** `backend/C02-C06-delete-cleanup-2026-12-25.md`. Code and tests AI-drafted.

| Item | Value |
|---|---|
| Where | A Linux x86_64 **copy** of the backend, run by the AI assistant. **Not yet run on the owner's Mac** |
| Code | Base `c5253c1` + the uncommitted `0004`, queue and clean-up slices |
| Python / PostgreSQL | 3.11.18 / 16.16, a disposable database per run, deleted afterwards |
| Command | `python scripts/run_db_tests.py --pg-bin <path> -- -q <test files>` from `backend/` |

| Run | Result |
|---|---|
| Copy before this slice, full suite | 528 passed |
| After this slice, full suite in three parallel parts | 166 + 185 + 190 = **541 passed**, 0 failed, 0 skipped |
| Unit tests only (`-m "not db"`) | 313 passed, 228 deselected |

Expected on the Mac with the full suite: 541 passed.

## Deliberate-bug check

Each change was made alone in a separate copy: no check for a document that uses the file; no check for a second run; no attempt limit; failing rows first; a failing save hides the original error; `delete` returns a value. The second-run change was **not** caught at first, so that test was extended. After that, all 6 of 6 were caught.

**Limitations:** in-memory storage, no real R2. The second run is simulated in one process. Owner's review pending.

## Later runs, 2026-12-25

| Run | Result |
|---|---|
| Owner's Mac, full suite at `0c0c003` | **497 passed**, 0 failed, 0 skipped |
| Owner's Mac, full suite at `b7bff8f` | **528 passed**, 0 failed, 0 skipped |
| Owner's Mac (Python 3.11.18, PostgreSQL 16.13), full suite at `569c28d` | **541 passed**, 0 failed, 0 skipped |
| Linux copy, new `F-C04-01` test on the old code | 2 failed, as expected: the bug is real |
| Owner's Mac, full suite with the `F-C04-01` fix on top of `569c28d` | **546 passed**, 0 failed, 0 skipped |

The runs at the three commits were made on 2026-12-25, after committing, with `scripts/run_db_tests.py`. Their full output was not kept.

The lost connection is simulated by an error raised after a real COMMIT or ROLLBACK. No network connection was cut.
