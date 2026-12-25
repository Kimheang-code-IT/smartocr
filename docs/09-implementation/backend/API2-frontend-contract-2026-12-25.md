# API changes for the frontend on main (`a675d03`)

## 1. Identification

| Field | Value |
|---|---|
| Record ID | API-S4 |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-25 |
| Source | `DEC-35`; `frontend/lib/api/admin-contracts.ts` and `adapters/http-adapter.ts` on `main` `a675d03` |
| Status (design) | Proposed |
| Status (implementation) | Implemented for development, AI-drafted, local commit only |
| Status (verification) | Passed for stated tests: `evidence-index/2026-12-25-API2-pytest-and-browser.md` |
| Reviewer | Owner's line-by-line review pending. **Kimheang's review is required before merge**: routes, login, file links and access rules |

## 2. Problem

`main` received a new frontend with its own API client. It uses other addresses and more functions than the API of `DEC-33`, which was written for the older screens with a patch. Both were made on the same day without knowing of each other.

## 3. What was chosen

The backend follows the contract in the frontend. No frontend file was changed; one optional test was added (`frontend/tests/e2e/http-mode.spec.ts`). The older patch in `handoffs/` is no longer needed.

The merge of `main` had no conflicts: `main` changed nothing in `backend/`.

| Changed | How it works now | Where |
|---|---|---|
| Documents | One address `/documents` for list, folder and upload; `PATCH` to rename | `app/api/documents.py` |
| Upload | A normal form upload, read by a small reader of our own, so no new package | `app/api/multipart.py` |
| Preview and download | A signed link that works for one file for one hour, without the cookie | `app/shared/signed_links.py` |
| OCR | `/ocr/jobs/{id}/result`; `/ocr/extract` accepts a file and a Bearer key | `app/api/ocr.py` |
| Workspaces | A person can create several and open one. The choice belongs to the session | `users/workspace_service.py` |
| Password reset | A 6-digit code; every session ends after the change | `auth/password_reset.py` |
| Settings and rules | Saved for the workspace or the platform, with a version number. An old version is refused | `app/modules/settings/` |
| Assistant | Proposes an action and does it only after "Confirm"; English and Khmer | `ai_assistant/replies.py`, `phrases.py` |
| Billing | Everybody is on the free plan. Paying answers "not available" | `app/modules/billing/` |

Migration `0008` only adds: tables `password_resets` and `shared_settings`, three columns in `assistant_messages`, one in `user_sessions`. No existing data changes.

## 4. Bug found by the browser test

Saving Khmer corrections failed with an error 500 when the database was created without UTF-8 (`SQL_ASCII`). The normal test databases use UTF-8, so the tests had not shown it. The API now sends UTF-8 and stores Khmer directly. `test_db_session.py` has a test for it.

**Found by the owner on the Mac:** uploading a file again was refused with 409, because its name was already used in the folder. The frontend on sample data allows it. The second `scan.pdf` is now saved as `scan (2).pdf`. Renaming to a used name is still refused.

## 4a. Compared with the hosted site (`DEC-36`)

The hosted site runs the same code as `main` `a675d03`: its style file and the texts in all its script files match a build of that commit, apart from what the hosting service adds. It shows sample data; the local site shows the database. All 31 pages have the same headings, buttons, columns and menus, apart from the data.

One real gap was found. Documents offers about 50 file types, and the backend refused everything except PDF, PNG and JPEG. It now stores the types of the frontend's list (also proposed in `API_DESIGN.md`):

- The name and the first bytes must agree. A program renamed to `report.pdf` is refused with 415.
- OCR and the API for programs still take PDF, PNG and JPEG only.
- Pages, drawings and text files are sent as downloads with a strict content policy, so a script in a file cannot run at the address of the API. The preview still shows them.
- Files are not scanned for viruses.

## 5. Limits

1. **No mail service.** Codes for a new password or email address are printed in the API terminal. Anybody who can read that terminal can use them.
2. **Saved but not used yet:** extraction rules, company settings, model settings, plan prices.
3. **The model is always the placeholder.** Another model is refused as "not connected".
4. **Built-in roles cannot be changed,** and there are no custom roles.
5. A platform administrator cannot retry a job of another workspace (404), because every query stays in one workspace.
6. File links stop working when the API restarts, unless `LINK_SIGNING_KEY` is set. Reloading the page makes new ones.
7. Stored files are checked by name and first bytes only. There is no virus scan.
8. The Khmer sentences of the assistant need a check by a native speaker.
9. The questions in section 7 of `API-http-api-2026-12-25.md` are still open.

## 10. Thesis capture

- Book section(s): 4.2 (architecture), 4.4 (database), 4.6 (all core modules), 5.2 (test results)
- Problem this solved: the frontend and the backend were developed in parallel against different contracts.
- What was chosen, and the alternative that was rejected: change the backend to the frontend's contract; rejected: patch the frontend again, because every later change on `main` would break the patch.
- Why: the contract file on `main` is typed and has its own tests, and one side only has to change.
- Figure or table to include, and its source file: the table in section 3.
- Outdated now: migration `0007` as the latest (now `0008`); the route table in `API-http-api-2026-12-25.md` §5; the frontend patch.
- Evidence: `evidence-index/2026-12-25-API2-pytest-and-browser.md`. Re-run on the final commit before quoting a number.
- What does not work or was not tested: section 5. No real OCR, no load test, no security test by a person.
- FST checklist: nothing new.
- Who did what: code, tests and this record written by an AI assistant (Claude Opus 5.6). The frontend is Kimheang's. Reviewed by: nobody yet.
- In my own words (student fills this in, 3 to 5 sentences):
