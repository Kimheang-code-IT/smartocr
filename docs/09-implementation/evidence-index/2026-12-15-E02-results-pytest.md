# Evidence: 2026-12-15 (third session), attempt review fixes, result reader, snapshot, object audit

**Record:** EV-2026-12-15-03
**Record of work:** `backend/E02-results-reports-lifecycle-2026-12-15.md`. Code and tests AI-drafted under `DEC-24`.

| Item | Value |
|---|---|
| Date / host | 2026-12-15, macOS 15.1 arm64 |
| Branch | `feature/49-backend-foundation`, from `4497ced` to `1a5509f` (+ this record's commit) |
| Python / PostgreSQL | 3.11.18 / 16.13, a fresh disposable loopback cluster per run (marked database `smartocr_macos_test`), deleted after each run (`pgrep` 0) |

| # | Run (from `backend/`) | Result | Exit |
|---|---|---|---|
| 1 | `test_d05_attempt_recording_db.py` with new tests 17–19, before the fix | 3 failed (`ConflictingReplay` did not exist), 13 passed | 1 |
| 2 | Same, after the fix | 16 passed (+ static guard 1) | 0 |
| 3 | Mutation: replay compares the kind only | 3 failed (17, 18, 19), 13 passed; file restored, `cmp` identical | 1 |
| 4 | New tests 23, 24 before the retry guard | **1 failed** (24), 17 passed | 1 |
| 5 | After the retry guard | 19 passed (18 db + static) | 0 |
| 6 | `test_e02_result_reader.py` + `test_e02_result_reader_db.py` | 19 passed (10 unit + 9 db) | 0 |
| 7 | Mutations: attempt filter removed / no fallback | 1 failed each (db_07 / db_06); restored | 1 |
| 8 | `test_f05_report_repository_db.py` + E02 modules | 23 passed | 0 |
| 9 | Mutations: page account filter / attempt filter removed | 1 failed each (db_04 / db_03); restored | 1 |
| 10 | `test_c06_object_audit_db.py` | 6 passed | 0 |
| 11 | Mutations: outage reported as missing / trashed skipped | 1 failed each (db_05 / db_02); restored | 1 |
| 12 | **Full suite** on the disposable database | **442 passed** (= 408 + 5 + 19 + 4 + 6) | 0 |
| 13 | Full suite without database variables | 295 passed, 147 skipped | 0 |

**Correction:** commit `6a2efaa`'s message says "12 unit"; the actual count is **10 unit** tests (7 parametrized + 3), as run 6 shows. History was not rewritten.

**Limitations:** the claim is simulated (D3 open); in-memory storage only; no CI (`B-08`); unapproved schema (`B-04`); no performance measurement; student review pending.
