# Schema review-fix slice — Kimheang 2026-12-23 (provisional)

| Field | Value |
|---|---|
| IDs | V2.0 **B04** (schema fixes), **D05/E02** recorder publication, **C06** (queue table only) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** under `DEC-29`; student review pending |
| Branch | `feature/49-backend-foundation` at `0c0c003` (local commit 2026-12-25, not pushed; 497 passed on the Mac) |
| Design | Conditional agreement of 2026-12-23; **DDL not yet signed off** |
| Verification | First version: **496 passed** (194 db tests) on disposable PostgreSQL 16.13; 302 unit tests. After the issuer change: **497 passed**, see §3 |

## 1. Scope

The schema items of `KIMHEANG-TECHNICAL-REVIEW-2026-12-23.md` §1.1 that the code
did not satisfy, plus the recorder change they require. Migration `0004`.

| Review item | Change |
|---|---|
| #2 | `users.oidc_issuer` (required, `DEC-31`); unique `(oidc_issuer, oidc_subject)` replaces `oidc_subject` alone |
| #6 | `object_deletions` table (durable cleanup queue), unique key, account-prefix CHECK |
| #10 | `ocr_jobs.result_schema_version` (nullable until D5 supplies the value) |
| #11 | `roles` unique `(id, account_id)`; `memberships` composite FK `(role_id, account_id)` |
| #12 | Unique `lower(key)` per account for workspace roles; system roles unchanged |
| #20 | CHECK `max_attempts > 0 AND 0 <= attempt_count <= max_attempts` |
| #21 | `page_results` FK `(job_id, attempt_number)` → `ocr_job_attempts` |
| #23 | CHECK: `processing` requires a complete lease |
| #24 | Partial unique index: one `pending/queued/processing` job per document |
| #25 | `page_results` FK `(document_id, page_number)` → `document_pages` |
| §3 | Recorder writes `document_pages` then `page_count`, and sets `review_state='pending'`, in the successful attempt's transaction |

Also: `OcrJobRecord` exposes `result_schema_version`; the OCR repository maps
the active-job unique violation to `Conflict(reason="active_job")`; the test
guard and table lists include `object_deletions`.

## 2. Behaviour changes (intended)

- A successful OCR attempt now leaves the document in **`needs_review`** until
  `review_state='accepted'`; `completed` follows the A02 §9 mapping.
- A second active job for the same document returns `Conflict`, not a raw
  integrity error.
- `page_results` rows cannot exist without their attempt and document page, so
  the recorder must publish **all** page facts in one transaction (already does).

## 3. Verification

Command (from `backend/`):

```text
.venv/bin/python scripts/run_db_tests.py --pg-bin "$HOME/.local/pgsql16/bin" -- -q
```

Result: **496 passed**, 0 failed, 0 errors, 0 skipped; 302 unit tests pass
separately. Evidence: `evidence-index/2026-12-23-review-fixes-pytest.md`.
Existing tests updated where the new rules change their fixture data
(migration chain, table set, duplicate-page setup, accepted-vs-needs-review).

**After the issuer change (`DEC-31`), 2026-12-23:** 497 passed, 0 failed, 0
skipped, on a copy of the backend on Linux (PostgreSQL 16.16, Python 3.11.18).
Not yet run on the owner's Mac. The new test is
`test_review_02_a_user_without_an_issuer_is_rejected`. Test users in nine test
files now name a synthetic issuer. Users that existed before `0004` get the
placeholder `urn:smartocr:issuer-not-recorded`; it matches no real provider, so
such a user needs a real issuer before they can log in.

## 4. Not done in this slice

| Item | Reason / next |
|---|---|
| #27 `StoragePort.delete` returns nothing | Contract change touching fake, saga, tests — separate slice with Kimheang's confirmation of the shape |
| Q6 cursor pagination (20/100) | Contract change across repositories/services/tests/frontend adapter — needs the cursor shape agreed |
| #6 upload wiring + purge runner | The table and its constraints exist; the obligation sink still needs `account_id` and a DB-backed sink; purge/retry belongs with C06 |
| #16 EXPLAIN evidence | Needs a representative dataset; planned with the index review |
| #19 DB-level immutability guard for `raw_text` | Trigger/privilege design still to agree; the service never updates it |
| Lease/worker tests | After ADR-003 finalization |
| Reviewer sign-off on `0004` DDL | **Not given.** The owner chose to go ahead without waiting (`DEC-31`); that is not Kimheang's approval |
| Platform-wide roles | Outside `0004`; own design when login is built (`DEC-31`) |

## 5. Change history

| Date | Change |
|---|---|
| 2026-12-23 | Slice implemented and tested (AI-drafted, `DEC-29`); not committed |
| 2026-12-23 | `oidc_issuer` made required and a test added (AI-drafted, `DEC-31`); not committed |
