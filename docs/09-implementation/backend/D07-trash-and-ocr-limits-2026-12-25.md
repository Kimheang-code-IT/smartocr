# Trash and OCR limits

## 1. Identification

| Field | Value |
|---|---|
| Record ID | D07 |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-25, trash changed 2026-12-26 |
| Source | `DEC-34`, `DEC-37`; `AD-16`, `AD-17`, `OD-08` in `DECISIONS.md` |
| Status (design) | Proposed. The limits are approved starting values (`AD-17`); only people empty the trash (`DEC-37`, answers `OD-08`) |
| Status (implementation) | Implemented, AI-drafted, local commit only |
| Status (verification) | Passed for stated tests: `evidence-index/2026-12-26-TRASH-pytest-and-browser.md` |
| Reviewer | Owner's line-by-line review pending. Kimheang: the worker values, the deletion, and the changes in Documents, Settings and the API contract |

## 2. Problem

A trashed folder with content could not be deleted for good, there was no way to empty the trash, and Settings promised a deletion after some days. The owner decided on 2026-12-26 that only people delete from the trash. The first version of this work (2026-12-25) had an automatic emptying, switched off; it is removed. The approved OCR limits were written down but not enforced.

## 3. How it works

| Rule | Where |
|---|---|
| Deleting a file or folder moves it to the trash. It stays there until somebody restores it, deletes it there, or empties the trash | `documents/item_service.py` |
| A trashed folder is deleted with everything that went to the trash with it (same `trashed_at`) | `_trashed_with` |
| Something that was trashed on its own before stays in the trash as its own item | `_trashed_with`, `_delete_folders` |
| "Empty trash" deletes everything in the trash of the open workspace: `POST /api/v1/documents/empty-trash` | `empty_trash` |
| Only the workspace owner may delete for good. Each deletion writes an audit entry | `documents.purge` |
| The stored files go on the deletion list, and the worker removes them. The worker never empties the trash | `worker/housekeeping.py` |
| The server still accepts `trashDays` from the frontend contract, without effect | `users/preferences.py` |
| An account with 2 processing jobs waits, over all workers | `ocr/queue.py`, `_within_account_limit` |
| An attempt is stopped after 300 seconds and tried again under the normal retry rules | `worker/settings.py` |

## 4. Risks and open questions

1. The trash grows until somebody empties it. Storage limits are not enforced yet.
2. "Empty trash" is one transaction. It was not measured with thousands of files.
3. 300 seconds for 50 pages is 6 seconds a page. No real OCR has been measured. `AD-17` asks for a test with large PDF files.
4. The lease is still 180 seconds (`DEC-29`), while `ENVIRONMENT.md` says 360. The lease is renewed every 30 seconds, so both work. Kimheang decides.

## 10. Thesis capture

- Book section(s): 4.6 (OCR queue, document management), 5.2 (test results), 6.3
- Problem this solved: one account could use every worker, and a trashed folder could not be deleted for good.
- What was chosen, and the alternative that was rejected: a lock per account in PostgreSQL and a second count; rejected: a count without a lock, because two workers can both see one running job and both start another.
- Why: the limit must hold when several workers claim at the same moment.
- Figure or table to include, and its source file: the rules table in section 3.
- Outdated now: any text about automatic emptying of the trash, and any text that says 6300 seconds per attempt.
- Evidence: `evidence-index/2026-12-25-LIMITS-pytest.md` (limits) and `evidence-index/2026-12-26-TRASH-pytest-and-browser.md` (trash). Re-run on the final commit before quoting a number.
- What does not work or was not tested: section 4. No real OCR, no load test.
- FST checklist: nothing new.
- Who did what: code, tests and this record written by an AI assistant (Claude Opus 5.6). Reviewed by: nobody yet.
- In my own words (student fills this in, 3 to 5 sentences):
