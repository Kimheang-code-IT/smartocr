# C02 / C06: storage delete contract and clean-up of failed uploads

## 1. Identification

| Field | Value |
|---|---|
| Record ID | C02.01 (delete contract), C04.04 and C06.03/C06.06 (clean-up list, partial) |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-25 |
| Source | Kimheang's review items #27 and #6 (`DEC-29`) |
| Status (implementation) | Implemented, AI-drafted. Main slice `569c28d` (local commit, not pushed). The `F-C04-01` fix came after it |
| Status (verification) | Passed for stated tests: `evidence-index/2026-12-25-C02-C06-cleanup-pytest.md` |
| Base | `b7bff8f` |
| Reviewer | Owner's line-by-line review pending. Kimheang: not reviewed |

## 2. Problem

- `StoragePort.delete` returned `True` or `False`. Kimheang asked for no return value, because "nothing to delete" is also a success (#27).
- When an upload failed **and** deleting its file failed too, nothing saved that fact. Migration `0004` created the table `object_deletions`, but no code used it (#6).

**Not in scope:** purging trashed documents, finding files that nobody recorded, and scheduling the clean-up. The first two need the retention decision (C06.02).

## 3. Files

| File | Change |
|---|---|
| `app/shared/storage/port.py`, `memory.py` | `delete` returns nothing. Closes `F-C02-02` |
| `app/modules/documents/object_cleanup.py` | New: `DeletionQueue.record` and `run_once` |
| `app/modules/documents/upload_service.py` | If saving the clean-up entry fails, the user still gets the original error and the file key is logged |
| `app/modules/documents/models.py` | Comment only |
| Tests | `test_c06_object_cleanup_db.py` (new, 17); one new unit test in `test_b05_s6_upload_service.py`; two existing delete tests changed to the new contract |

No migration. The table and its rules come from `0004`.

## 4. How the clean-up works

1. An upload fails, and deleting its file fails too. `record` saves the file key in its own transaction.
2. Later, `run_once` lists waiting rows, those with the fewest attempts first.
3. For each row: a short transaction checks that no document uses the file and counts the attempt. Then the file is deleted with no transaction open. Then a second short transaction writes the result.

| Event | Result |
|---|---|
| Storage still down | `last_error = storage_error`, tried again in the next run until the limit |
| Limit reached | The row stays, not deleted, for a person to check |
| File already gone | Success |
| Two runs at once | Only one takes the row, because the update must match the attempt count it saw |
| Crash after the delete | The next run deletes again, which is harmless |
| A document uses the file | Never deleted, `last_error = still_referenced` |

## 5. For the person who wires the application

- Pass `DeletionQueue(uow_factory).record` as `obligation_sink`.
- Call `run_once(storage, limit=..., max_attempts=..., min_age_seconds=...)` on a schedule. No value has a default, and the schedule is the delay between attempts. **Nothing calls it yet.**

## 6. Finding `F-C04-01`: fixed 2026-12-25

**The bug,** reproduced by test `c06_cl_11`, which fails on the old code: if the database connection breaks exactly while COMMIT is being confirmed, the document may be saved although the upload sees an error. `commit_staged_object` then deleted the file at once, and the document was left without its original.

**The fix:** an error before COMMIT still deletes the file at once. If COMMIT itself fails and the error is not a constraint error, the file is kept and recorded as `commit_outcome_unknown`. The clean-up deletes it later only if no document uses it. `min_age_seconds` lets a COMMIT that is still running finish first.

**What remains:** the user sees an error although the document may exist, and a second upload with the same name is then refused as a duplicate. If the document exists, its row stays in the list as `still_referenced`, which is harmless. If the row cannot be saved either, only an error line in the log names the file.

## 7. Thesis capture

- Book section(s): 4.6 (documents and storage), 5.2 (failure and recovery results), 6.2 (`F-C04-01`), 6.3 (limits)
- Problem this solved: a file left in storage after a failed upload was forgotten.
- What was chosen, and the alternative that was rejected: a table of promised deletions that is retried. Rejected: retrying only in memory, because a crash forgets it.
- Why: storage and PostgreSQL cannot share one transaction, so the promise must be saved on its own.
- Figure or table to include, and its source file: table in section 4; flowchart of the three steps in `object_cleanup.py`.
- Evidence: `evidence-index/2026-12-25-C02-C06-cleanup-pytest.md`. Re-run on the final commit before quoting a number in the book.
- What does not work or was not tested: no real R2, no schedule. The lost connection is simulated.
- Who did what: code, tests and this record written by an AI assistant (Claude Opus 5.6). Reviewed by: nobody yet.
- In my own words (student fills this in, 3 to 5 sentences):
