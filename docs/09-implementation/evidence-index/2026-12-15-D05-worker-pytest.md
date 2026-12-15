# Evidence: 2026-12-15, R2 fix, attempt recording (D05/D06/E02), storage contract

**Record:** EV-2026-12-15-02
**Record of work:** `backend/D05-worker-integration-2026-12-15.md`. Code and tests AI-drafted under `DEC-23`.

| Item | Value |
|---|---|
| Date / host | 2026-12-15 (second session), macOS 15.1 arm64 |
| Branch | `feature/49-backend-foundation`, from `97b3e02` to `2b270b2` (+ this record's commit) |
| Python / PostgreSQL | 3.11.18 / 16.13, a fresh disposable loopback cluster per run, marked database `smartocr_macos_test`, deleted after each run (`pgrep` 0) |

| # | Run (from `backend/`) | Result | Exit |
|---|---|---|---|
| 1 | S3 + S4 DB modules with memberships in fixtures and the new R2 tests, before the fix | **2 failed** (the R2 tests), 47 passed | 1 |
| 2 | Full suite after the fix | 1 failed: `s3_db_06` (unknown owner now refused earlier by design); test adjusted to keep covering the re-raise branch | 1 |
| 3 | Full suite | **386 passed** | 0 |
| 4 | `test_d05_attempt_recording_db.py` (12 tests) | 12 passed, first run | 0 |
| 5 | With the concurrent duplicate test added | 13 passed | 0 |
| 6 | `test_d05_attempts_static.py` + T-B04-31 | 3 passed | 0 |
| 7 | `test_storage_contract_memory.py` | 8 passed | 0 |
| 8 | **Full suite** on the disposable database | **408 passed**, 0 skipped (= 386 + 13 + 1 + 8) | 0 |
| 9 | Full suite without database variables | 285 passed, 123 skipped | 0 |

## Mutation check, `attempts.py` (one disposable cluster each; original restored and `cmp`-identical)

| Mutation | Detected by | Result |
|---|---|---|
| M1 no token fencing | `db_10` | 1 failed, 11 passed |
| M2 re-send always stale | `db_12` | 1 failed, 11 passed |
| M3 worker budget instead of the job's | `db_21` | 1 failed, 11 passed |
| M4 no account filter on the job | `db_14` | 1 failed, 11 passed |
| M5 no `FOR UPDATE` on the job row | `db_16` | 1 failed |

**Limitations:** the claim is simulated by a test helper (D3 open); fakes for engine, pages and storage; single machine, no CI (`B-08`); unapproved schema (`B-04`); student review pending.
