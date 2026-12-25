# HTTP API for the existing frontend (development version)

> **Changed the same day by `API2-frontend-contract-2026-12-25.md` (`DEC-35`)** for the new frontend on `main`. Sections 3 (email), 5, 8 and 9 describe the first version. The current list of routes is at `/docs` of the running API.

## 1. Identification

| Field | Value |
|---|---|
| Record ID | API-S1 (login, settings, members), API-S2 (documents, OCR), API-S3 (keys, reports, assistant, administration) |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-25 |
| Source | Owner's request of 2026-12-25 (`DEC-33`); the screens of `frontend/` at `d5ea859` |
| Status (design) | Proposed |
| Status (implementation) | Implemented for development, AI-drafted, local commits only |
| Status (verification) | Passed for stated tests: `evidence-index/2026-12-25-API-pytest-and-browser.md` |
| Base | `e9f92ed` |
| Reviewer | Owner's line-by-line review pending. **Kimheang's review is required before merge**: routes, login and access rules are his area |

## 2. Problem

The frontend ran only on sample data in the browser. This work gives every screen that asks for data a real answer from PostgreSQL, in the shape the screen already uses.

## 3. What stands in for missing parts

| Part | Development version | Replaced by |
|---|---|---|
| Login | Email and password (scrypt), session in an HttpOnly cookie | OIDC (`D4`) |
| OCR | `worker/development.py`; its text always starts with "NOT REAL OCR" | dots.ocr adapter and page renderer |
| Storage | `LocalStorage`, a folder | R2 (`B-11`) |
| Email | None. The code to confirm a new address is returned to the screen | Mail service |
| Assistant | Fixed rules over the workspace's data, every answer marked `mock` | A model decision (`FR-06`) |

`Settings` refuses these switches unless `APP_ENV=development`.

## 4. Files

| Part | Files |
|---|---|
| Routes | `app/api/*.py`, `app/main.py`, `app/services.py` |
| Login and people | `app/modules/auth/`, `app/modules/users/` |
| Audit | `app/modules/audit/` |
| Documents | `documents/item_service.py`, `item_queries.py`, `shared/storage/local.py` |
| OCR | `ocr/job_service.py`, `options.py`, `history.py`, `worker/development.py`, `worker/housekeeping.py` |
| Keys, reports, assistant | `app/modules/developer_api/`, `reports/service.py`, `ai_assistant/` |
| Migrations | `0005` (sessions, login events, preferences, audit), `0006` (OCR runs, options, corrections), `0007` (API keys, usage, assistant) |
| Demo data | `scripts/seed_demo.py` |

## 5. Routes (all under `/api/v1`)

| Group | Routes |
|---|---|
| Sign-in | `POST /auth/signup`, `/auth/login`, `/auth/logout`; `GET /auth/session` |
| Own account `/me` | profile, avatar, preferences, email change, password, reauthentication, sessions, export, delete OCR history, delete documents, delete account |
| Workspace | `/workspace/members` (list, invite, role, status, remove), `/workspace/roles`, `/workspace/audit-logs` |
| Documents | `/documents` (list, upload), `/documents/search`, `/documents/folders`, move, trash, restore, delete permanently, rename, copy, corrections, content |
| OCR | `/ocr/jobs` (list, start, read, retry), `/ocr/jobs/{id}/result`, `/ocr/extract` (API key) |
| Developer | `/keys` (list, create, rotate, revoke), `/usage`, `/usage/events` |
| Reports | `/reports`, `/reports/dashboard`, `/reports/activity` |
| Assistant | `/assistant/threads`, `/assistant/threads/{id}`, `/assistant/messages` |
| Platform admin | `/admin/users`, `/admin/audit-logs`, `/admin/overview`, `/admin/workspaces`, `/admin/usage`, `/admin/system/health` |

Lists use page numbers, as the frontend does. Errors use one body: `{"error": {"code", "message", "request_id", "fields"}}`.

## 6. Rules worth knowing

- The session cookie is `HttpOnly` and `SameSite=Lax`. A request that changes data and comes from another website's address is refused (`Origin` check).
- Passwords, session tokens and API keys are stored only as hashes. An API key is shown once.
- Every query is limited to one workspace. Something in another workspace is answered with 404, never 403.
- Every important change writes an audit row in the same transaction.
- Password, email, privacy and account changes need the password again (a 5-minute permission).
- An API key acts for the person who created it, with that person's current role. It is revoked when the person is suspended or removed.
- Platform administrators see numbers, never file names or document text.
- A person's corrections are saved beside the OCR text, which never changes.

## 7. Decisions that need confirmation

1. **Role names.** The approved decisions of 2026-12-21 say Owner, Developer, Member. The frontend uses owner, member, viewer, so the API does too. The team must choose one set.
2. **API key owner (`R4`).** Keys belong to a workspace and act for their creator. Provisional.
3. **Monthly limit.** 500 API requests, the number shown on the screen. No plan was approved.
4. **Extracted fields.** One field per page (`page_1`, …), because the real fields are not decided (`D5`).

## 8. Not done

- Trash is **not** emptied automatically unless `OCR_WORKER_EMPTY_TRASH=true`, although Settings offers a number of days (`OD-08` is open). See `D07-trash-and-ocr-limits-2026-12-25.md`.
- The API does not count PDF pages at upload; the worker refuses more than 50 pages.
- Billing, plans, support tickets, extraction rules, platform settings, model settings and editing role permissions: those screens make no API calls, or have no approved design.
- Folders cannot be copied. The API says so.
- Password reset, two-factor login and login limits per IP address.

## 9. Frontend

The frontend had no connection for most screens. The changes are a patch for Kimheang: `handoffs/2026-12-25-frontend-http-adapter.md`.

## 10. Thesis capture

- Book section(s): 4.1 (FR-01, 02, 03, 07, 09 to 12), 4.2 (architecture), 4.4 (database), 4.6 (all core modules), 5.2 (test results), 6.2 and 6.3
- Problem this solved: the interface and the data layer existed but were not connected, so no user action was stored.
- What was chosen, and the alternative that was rejected: server sessions in PostgreSQL with an HttpOnly cookie; rejected: a token in the browser's storage, because any script on the page could read it. An API that follows the frontend's existing shapes; rejected: a new contract, because every screen would change.
- Why: a session row can be ended at once when a person is suspended.
- Figure or table to include, and its source file: route table (section 5); stand-in table (section 3); sequence "upload, queue, worker, review" from `app/api/documents.py`, `ocr/job_service.py`, `worker/loop.py`.
- Outdated now: every ERD, data dictionary and table count that says 12 tables or migration `0004` (now `0007`); the architecture figure without an HTTP layer; `REQUIREMENT_TRACEABILITY.md` was updated today.
- Evidence: `evidence-index/2026-12-25-API-pytest-and-browser.md`. Re-run on the final commit before quoting a number.
- What does not work or was not tested: section 8. No real OCR, so no accuracy or speed result exists. No load test and no security test by a person.
- FST checklist: passwords use scrypt. The checklist names Bcrypt or Argon2, so ask the supervisor whether scrypt or OIDC satisfies it.
- Who did what: code, tests, frontend patch and this record written by an AI assistant (Claude Opus 5.6). Reviewed by: nobody yet.
- In my own words (student fills this in, 3 to 5 sentences):
