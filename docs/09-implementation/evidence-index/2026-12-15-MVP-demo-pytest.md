# Evidence: 2026-12-15 (fourth session), synthetic MVP demonstration, F-MVP-01, document service

**Record:** EV-2026-12-15-04
**Record of work:** `backend/MVP-workflow-demo-2026-12-15.md`. Code and tests AI-drafted under `DEC-25`.

| Item | Value |
|---|---|
| Date / host | 2026-12-15, macOS 15.1 arm64 |
| Branch | `feature/49-backend-foundation`, from `df1c933` to `ffef679` (+ this record's commit) |
| Python / PostgreSQL | 3.11.18 / 16.13, a fresh disposable loopback cluster per run (marked database), deleted after each run (`pgrep` 0) |

| # | Run (from `backend/`) | Result | Exit |
|---|---|---|---|
| 1 | `test_mvp_workflow_db.py`, first attempt | collection error: `AttemptPolicy` refuses `backoff_base_seconds=0` (test configuration; set to 1.0) | 2 |
| 2 | Same, before the fix | **2 failed**: `mvp_06` (`queued`/`engine_unexpected` instead of `failed`/`source_missing`), `mvp_07` (`engine_unexpected` instead of `storage_unavailable`); 7 passed | 1 |
| 3 | After the fix: `mvp`, `d05_ocr_processing`, `d05_attempt_recording_db` | 48 passed | 0 |
| 4 | Full suite | **454 passed** | 0 |
| 5 | Mutation: `ObjectMissingError` branch removed | 2 failed (`mvp_06`, `d05_12`), 31 passed; restored, `cmp` identical | 1 |
| 6 | `test_c05_document_service_db.py` | 7 passed | 0 |
| 7 | Mutations: missing batch item not raised / per-item authorization removed | 2 failed (`svc_db_03`, `svc_db_04`) / 1 failed (`svc_db_06`); restored | 1 |
| 8 | **Full suite** | **461 passed** | 0 |
| 9 | Full suite without database variables | 299 passed, 162 skipped | 0 |
| 10 | `pytest tests/test_mvp_workflow_db.py tests/test_c05_document_service_db.py -v` | 16 passed (all 9 demo cases and 7 service cases listed PASSED) | 0 |

**Limitations:** synthetic substitutes as listed in the record §6; no CI (`B-08`); unapproved schema (`B-04`); no OCR-quality or performance measurement; student review pending.
