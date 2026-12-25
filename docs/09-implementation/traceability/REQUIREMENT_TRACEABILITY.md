# Requirement Traceability — FR-01…FR-13 (provisional)

**Owner:** Un Vongvechika (@Ladychka)
**Date:** 2026-12-09
**Purpose:** close the `DEF-06` gap (no requirement→code→test mapping) with the **actual** state, not the plan.
**Rule:** a mechanism is not a feature. "Partial — mechanism" means an independently testable piece exists; the user-facing capability does not.

| Requirement | Implemented now | Tests / evidence | Status | Precise blocker |
|---|---|---|---|---|
| **FR-01** Image/PDF upload | `intake.py` (sniff/size/hash, bounded read), `storage/upload.py` (stage + compensation), `keys.py`, `integrity.py` | `test_intake`, `test_bounded_read`, `test_upload_saga`, `test_storage_keys`, `test_storage_integrity`, composition | **Partial — mechanism** | No HTTP route (`B-05`), no R2 adapter (`B-11`), upload limits unapproved (`M-13`/Q3) |
| **FR-02** Asynchronous OCR | `ocr/lifecycle.py` (5-state table, retry/backoff), `ocr/results.py` (page validation), `imaging.py` (PNG/JPEG dimensions) | `test_job_lifecycle` (23), `test_page_results` (11), `test_imaging` | **Partial — mechanism** | **Updated 2026-12-23:** queue, worker loop and result persistence exist and pass with fakes (`ocr/queue.py`, `worker/`, `test_d03_queue_db`, `test_d04_worker_loop`, `test_d06_worker_db`). Missing: real OCR engine, page renderer and R2; OCR output contract (`D5`); ADR-003 approval |
| **FR-03** Preview and correction | `normalization.py` (versioned, raw preserved); page results validated | `test_normalization`, `test_page_results` | **Partial — mechanism** | Correction tables and versioned history not implemented; blocked by `B-04`/`B-05` (`E03`) |
| **FR-04** Classification | None | — | **Not started** | `D7` scope unresolved; tables deliberately excluded |
| **FR-05** Structured fields | None | — | **Not started** | `F01` field contract (`D5`); extraction module owned with Kimheang |
| **FR-06** AI assistant | None | — | **Deferred** | Stretch scope; no model/permission decision |
| **FR-07** Document management | Key format + account-scope check, integrity verification; no folder/repository logic | `test_storage_keys`, `test_storage_integrity`, composition | **Partial — mechanism** | No repositories/folders (`B-05`), no schema approval (`B-04`) |
| **FR-08** Export | None | — | **Not started** | Reports/export owned by Kimheang; `F06` contract |
| **FR-09** Reporting | None | — | **Not started** | `F05` query services need DB; filter/aggregate semantics unapproved |
| **FR-10** User security | DB session/UoW behaviour verified on real PostgreSQL (B02); intake validation; key scope | `test_db_session` (7), `test_core_schema`, `test_storage_keys` | **Partial** | OIDC/RBAC/session model owned by Kimheang (`D4`, `B-05`); identity model authorship `R-08` |
| **FR-11** Developer management | None | — | **Not started** | Kimheang-owned (#56); quota semantics `R-09` |
| **FR-12** Public OCR API | None | — | **Not started** | Kimheang-owned routes/contracts (#56); `B-05` |
| **FR-13** Operations | DB migration/rollback verified locally; no CI/deploy | DB suite 32 passed (2026-12-09) | **Partial — local only** | No CI (`B-08`), no staging, no backup/restore drill |

## Cross-cutting evidence

- **Database suite:** 32 passed on a disposable PostgreSQL 16 under the B04-R01 guard (`evidence-index/2026-12-09-db-suite-and-mechanisms.md`).
- **No-database suite:** 174 passed, 30 skipped (2026-12-09).
- **Integration composition:** 8 tests cover upload → storage → commit → lifecycle → results → normalization + integrity/scope.
- **Requirements source:** `docs/01-project/REQUIREMENTS.md:7-22`.

## Honest limitations

- No end-to-end path exists: there is no route, database-backed service, worker or real storage adapter.
- FR-04/05/06/08/09/11/12 have **no** implementation; listing them as "not started" is deliberate.
- This matrix maps mechanisms to requirements; it does not claim requirement acceptance.
