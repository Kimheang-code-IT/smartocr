# B05-S5: OCR job repository, submission and read side (implementation record)

| Field | Value |
|---|---|
| ID | B05-S5 (B05 plan §3.3; A02 §7 `start_job`/`get_job`; D01-T1, D01-T2) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-20`; scope choices under `DEC-21`; student line-by-line review pending |
| Issue | #50 (DB/service), #53 (worker/OCR, shared). Issue text not re-read (`B-01`) |
| Branch / commit | `feature/49-backend-foundation`; feat `a254688` |
| Design | **Proposed**, provisional. Unapproved `ocr_jobs` table (`B-04`); `B-05`, `B-07` (D3/D5), `B-09` open |
| Implementation | **Implemented** 2026-12-14 (submission and reads only) |
| Verification | **Passed for stated tests**: 6 static + 14 PostgreSQL; full suite 337 passed; mutation check 4/4 (`evidence-index/2026-12-14-B05-S5-pytest.md`) |

## 1. Scope

**In:** `submit` (D01-T1, idempotent), `mark_queued` (D01-T2), `get`, `list_for_document`, in `backend/app/modules/ocr/repository.py`.

**Deliberately out (blocked by D3, the queue mechanism, a team and supervisor decision):** claim, lease, heartbeat, complete, fail, retry scheduling, lease-expiry recovery, attempt rows and page-result writes. A static test (S5-06) fails if a claim/lease method or `SKIP LOCKED` appears before D3 is decided.

## 2. Design (as implemented)

| Element | Behaviour | Why |
|---|---|---|
| Shared rules | `Scope` everywhere, `NewOcrJob` without an account field, no commit/rollback, SAVEPOINT per write, frozen `OcrJobRecord` | AC-B05-02/03/06 |
| Idempotent `submit` | `INSERT … ON CONFLICT (account_id, idempotency_key) DO NOTHING RETURNING`. No row means a replay: the existing job is read; same document → `Submission(created=False)`, other document → `Conflict(field=idempotency_key)` | A02 §11 rule 6: a replay returns the original, never a new row. `ON CONFLICT` makes a concurrent duplicate wait and then do nothing, with no exception to catch |
| Active document | `FOR SHARE` read of the document (account + not trashed) before the insert; else `ResourceNotFound("document")` | Same rule as S3 `F-S4-01`; the composite FK checks the account but not the trash |
| Input checks | Blank key → `ValidationFailed(field=idempotency_key)`; `max_attempts < 1` → `ValidationFailed(field=max_attempts)` | Reject before touching the database |
| Policy values | `max_attempts` has **no default**; the key comes from the caller | D04 retry budget and Q7 (header, retention) are pending review |
| `mark_queued` | `UPDATE … WHERE status = 'pending'`; already `queued` → returned unchanged; `processing`/`completed`/`failed` → `Conflict(field=status, status=…)`; other account → `None` | D01-T2 only; transitions checked with `lifecycle.validate_transition`, so the drafted state machine stays the single source |
| `list_for_document` | Newest first (`created_at DESC, id DESC`), bounded page; another account's document gives an empty page | No error that reveals the document exists |
| Cross-module read | The OCR repository reads the `documents` **table** (model import, not a repository import) for the active check | Only a read in the same transaction can hold the share lock. **Flagged for review** as a module-boundary exception; the alternative is a document-service check without the lock |

## 3. Tests

Static (`test_b05_s5_ocr_job_repository.py`): S5-01 no commit/rollback/close · S5-02 `scope` everywhere, no `account_id` · S5-03 no account field and no `max_attempts` default · S5-04 no other module's repository · S5-05 protocol match · S5-06 public API is exactly the four methods and no `SKIP LOCKED` (D3 guard).

PostgreSQL (`test_b05_s5_ocr_job_repository_db.py`):

| ID | Scenario |
|---|---|
| 01 | `pending`, account from scope, `max_attempts` stored, no lease, `created=True` |
| 02 | Replay returns the identical job, `created=False`, one row |
| 03 | Same key, other document → `Conflict`; account B may reuse the key |
| 04 | Document in another account, trashed or missing → `ResourceNotFound("document")`; no row |
| 05 ×3 | Empty/blank key, `max_attempts = 0` → `ValidationFailed` with the field |
| 06 | **Two connections** submit the same key: T2 observed blocked while T1 is open, then gets T1's job as a replay; one row |
| 10 | `pending → queued` sets `queued_at`; repeat is idempotent; other account → `None` |
| 11 ×3 | From `processing`/`completed`/`failed` → `Conflict` with the state |
| 20 | `get` scoped; list newest first in pages 2/2/1; another account sees an empty page |
| 21 | Rolled-back unit leaves no job |

**Mutation check** (original restored, `cmp`-identical): M1 no active-document check → 1 failed; M2 plain insert without `ON CONFLICT` → 3 failed; M3 replay ignores the document → 1 failed; M4 `mark_queued` without the `pending` guard → 3 failed.

## 4. Limitations

- No worker side at all until D3 is decided; jobs can be submitted and queued but not processed.
- Idempotency keys never expire (the schema's unique constraint is permanent; Q7 proposes 24 h).
- A replay returns the job in its **current** state, not as it was at first submission.
- The cross-module table read (§2, last row) needs Kimheang's/the team's agreement.
- Unapproved schema (`B-04`); no CI (`B-08`).

## 5. Defence questions (for the student)

1. Why `ON CONFLICT DO NOTHING` instead of catching the unique-violation error?
2. What does T2 wait for in test 06, and what would happen under `REPEATABLE READ`?
3. Why is a reused key for a different document a conflict rather than a new job?
4. Why does this slice refuse to implement `claim`, and which decision unblocks it?
5. Why does `max_attempts` have no default in code while the schema has one?

## 6. Change history

| Date | Change |
|---|---|
| 2026-12-14 | Implemented and verified (AI-drafted, `DEC-20`/`DEC-21`) |
