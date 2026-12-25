# Trash retention and OCR limits

## 1. Identification

| Field | Value |
|---|---|
| Record ID | D07 |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-25 |
| Source | `DEC-34`; `AD-16`, `AD-17`, `OD-08` in `DECISIONS.md` |
| Status (design) | Proposed. The limits are approved starting values (`AD-17`); the trash retention is not decided (`OD-08`) |
| Status (implementation) | Implemented, AI-drafted, local commit only |
| Status (verification) | Passed for stated tests: `evidence-index/2026-12-25-LIMITS-pytest.md` |
| Reviewer | Owner's line-by-line review pending. Kimheang: the worker values and the deletion |

## 2. Problem

Settings says that documents in the trash are deleted after 7, 30 or 90 days, but nothing deleted them. The approved OCR limits were written down but not enforced.

## 3. How it works

| Rule | Where |
|---|---|
| The worker empties the trash only with `OCR_WORKER_EMPTY_TRASH=true`. The default is off | `worker/settings.py`, `worker/housekeeping.py` |
| The document owner's `trashDays` decides. Without a saved choice it is 30 | `documents/trash_retention.py` |
| A document with a queued or processing job is left alone | same |
| A folder goes only when it is empty, so nested folders need several rounds | same |
| Each deletion writes an audit entry without a person. The file goes through the deletion list | same |
| At most 100 documents and 100 folders in one round (`cleanup_batch`) | same |
| An account with 2 processing jobs waits, over all workers | `ocr/queue.py`, `_within_account_limit` |
| An attempt is stopped after 300 seconds and tried again under the normal retry rules | `worker/settings.py` |

## 4. Risks and open questions

1. **Switching it on affects everybody.** People who never opened Settings have 30 days. Older trash is deleted in the first rounds and cannot be restored.
2. While it is off, the text in Settings promises something that does not happen. The team should decide `OD-08`, then either switch it on or remove the setting.
3. 300 seconds for 50 pages is 6 seconds a page. No real OCR has been measured. `AD-17` asks for a test with large PDF files.
4. The lease is still 180 seconds (`DEC-29`), while `ENVIRONMENT.md` says 360. The lease is renewed every 30 seconds, so both work. Kimheang decides.

## 10. Thesis capture

- Book section(s): 4.6 (OCR queue, document management), 5.2 (test results), 6.3
- Problem this solved: one account could use every worker, and a stated deletion rule did not exist.
- What was chosen, and the alternative that was rejected: a lock per account in PostgreSQL and a second count; rejected: a count without a lock, because two workers can both see one running job and both start another.
- Why: the limit must hold when several workers claim at the same moment.
- Figure or table to include, and its source file: the rules table in section 3.
- Outdated now: any text that says 6300 seconds per attempt.
- Evidence: `evidence-index/2026-12-25-LIMITS-pytest.md`. Re-run on the final commit before quoting a number.
- What does not work or was not tested: section 4. No real OCR, no load test.
- FST checklist: nothing new.
- Who did what: code, tests and this record written by an AI assistant (Claude Opus 5.6). Reviewed by: nobody yet.
- In my own words (student fills this in, 3 to 5 sentences):
