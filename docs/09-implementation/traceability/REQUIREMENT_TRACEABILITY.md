# Requirement Traceability — FR-01…FR-13 (provisional)

**Owner:** Un Vongvechika (@Ladychka)
**Date:** 2026-12-09, updated 2026-12-25 (`DEC-33`)
**Purpose:** close the `DEF-06` gap (no requirement→code→test mapping) with the **actual** state, not the plan.
**Rule:** a mechanism is not a feature. "Partial — mechanism" means an independently testable piece exists; the user-facing capability does not.

| Requirement | Implemented now | Tests / evidence | Status | Precise blocker |
|---|---|---|---|---|
| **FR-01** Image/PDF upload | API and screen upload with type, size and name checks; local folder instead of R2 | `test_api_documents_db` | **Implemented for development** | R2 (`B-11`), review |
| **FR-02** Asynchronous OCR | Jobs, queue, worker, retry and history; **placeholder engine, no real OCR** | `test_api_documents_db`, `test_d03_*` | **Partial: no real OCR** | Engine adapter and page renderer (`B-08`) |
| **FR-03** Preview and correction | Preview, corrections beside the original text, "reviewed" state | `test_api_documents_db` | **Implemented for development** | Version history of corrections (`E03`) |
| **FR-04** Classification | None | — | **Not started** | `D7` scope unresolved; tables deliberately excluded |
| **FR-05** Structured fields | None | — | **Not started** | `F01` field contract (`D5`); extraction module owned with Kimheang |
| **FR-06** AI assistant | Stored conversations with fixed answers, marked as mock; proposed actions run after "Confirm" | `test_api_assistant_db` | **Partial: no AI model** | Model decision |
| **FR-07** Document management | Folders, search, filters, move, copy, rename, trash, restore, permanent delete | `test_api_documents_db` | **Implemented for development** | Retention decision for trash |
| **FR-08** Export | None | — | **Not started** | Reports/export owned by Kimheang; `F06` contract |
| **FR-09** Reporting | Dashboard, date-range report, activity, platform numbers | `test_api_reports_db` | **Implemented for development** | Report screen, export |
| **FR-10** User security | Development login, sessions, password reset, several workspaces, three workspace roles, platform roles, audit log | `test_api_auth_db`, `test_api_members_db`, `test_api_contract_db` | **Partial: development login** | OIDC (`D4`), role names, Kimheang's review |
| **FR-11** Developer management | API keys: create once, rotate, revoke; usage and a monthly limit | `test_api_developer_db` | **Implemented for development** | Plans and quotas (`R-09`) |
| **FR-12** Public OCR API | `POST /ocr/extract` and result with an API key | `test_api_developer_db` | **Implemented for development** | Kimheang's review of the contract |
| **FR-13** Operations | DB migration/rollback verified locally; no CI/deploy | DB suite 32 passed (2026-12-09) | **Partial — local only** | No CI (`B-08`), no staging, no backup/restore drill |

## Cross-cutting evidence

- **Database suite:** 32 passed on a disposable PostgreSQL 16 under the B04-R01 guard (`evidence-index/2026-12-09-db-suite-and-mechanisms.md`).
- **No-database suite:** 174 passed, 30 skipped (2026-12-09).
- **Integration composition:** 8 tests cover upload → storage → commit → lifecycle → results → normalization + integrity/scope.
- **Requirements source:** `docs/01-project/REQUIREMENTS.md:7-22`.

## Honest limitations

- An end-to-end path exists since 2026-12-25 for development only: placeholder OCR, development login, files in a local folder.
- FR-04, FR-05 and FR-08 have **no** implementation; listing them as "not started" is deliberate.
- This matrix maps mechanisms to requirements; it does not claim requirement acceptance.
