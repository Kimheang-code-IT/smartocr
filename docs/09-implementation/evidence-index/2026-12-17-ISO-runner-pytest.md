# Evidence: 2026-12-17, isolation-audit fixes and the repository test runner

**Record:** EV-2026-12-17-01
**Record of work:** `backend/ISO-repro-integration-2026-12-17.md`. Code and tests AI-drafted under `DEC-26`.

| Item | Value |
|---|---|
| Date / host | 2026-12-17, macOS (Darwin 24.1.0 arm64) |
| Branch | `feature/49-backend-foundation`, from `253d0bf` to `ea830c1` (+ this record's commit) |
| Python / PostgreSQL | 3.11.18 / 16.13 (local binaries `~/.local/pgsql16`) |

| # | Run (from `backend/`) | Result | Exit |
|---|---|---|---|
| 1 | `d05_db_25` before the fix (session script) | **1 failed**: "DID NOT RAISE StaleAttempt" (pages filed under the other document) | 1 |
| 2 | `test_d05_attempt_recording_db.py` + `test_mvp_workflow_db.py` after the fix | 28 passed | 0 |
| 3 | Full suite, with F-ISO-02 added (session script) | **462 passed** | 0 |
| 4 | Mutation: document check disabled | 1 failed (`d05_db_25`), 18 passed; restored, `cmp` identical | 1 |
| 5 | `tests/test_run_db_tests_script.py` (no database) | first collection error (module not registered for dataclasses; fixed in the test), then **7 passed** | 0 |
| 6 | `python scripts/run_db_tests.py --pg-bin ~/.local/pgsql16/bin --report <scratch>/run1.md -- -q` | **469 passed, 0 failed, 0 errors, 0 skipped**; summary: Darwin 24.1.0 arm64, Python 3.11.18, PostgreSQL 16.13, commit `46cba7f` with uncommitted changes (the runner itself), database `smartocr_run_test_4c009b68`, cleanup "server stopped, directory deleted"; afterwards no `smartocr-pgtest-*` directory and 0 postgres processes | 0 |
| 7 | Same runner with `-- -q -k no_test_matches_this` | 469 deselected; summary "Exit status 5", cleanup done; 0 postgres processes | 5 (reported) |

**Limitations:** the runner is verified on macOS only, not on Windows or Linux; no CI (`B-08`); synthetic data; student review pending.
