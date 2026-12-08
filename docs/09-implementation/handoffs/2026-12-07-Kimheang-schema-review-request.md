# Handoff — Kimheang review request: A02 contracts + B03 core schema (2026-12-07)

**From:** Un Vongvechika (@Ladychka)
**To:** Moeng Kimheang (@Kimheang-code-IT)
**Status:** Request for review. Nothing is approved by this document. **This draft has not been sent** (2026-12-08).
**Branch:** `feature/49-backend-foundation` (local; checkpoint commits `df6a29d`/`4f5ac7a`; no PR, not pushed)

## 1. Why this request exists

Phase A (A01–A05) and the B01/B02 foundation are drafted, but two design approvals are still open and block merging:

- `B-05` — the service-interface sheet (A02 §4–§11) is not agreed.
- `B-04` — the physical schema has not been reviewed; `R-08` (who authors the identity models) is also open.

To make the review concrete, B03/B04 were implemented as an **unapproved provisional draft** (11 tables, 3 reversible migrations, 18 tests) under `DEC-09`. The draft is preserved only as local checkpoint commits and must not be merged or applied to a shared database until this review happens.

## 2. What to review (in order)

| # | Item | Location |
|---|---|---|
| 1 | Identity/tenant context and typed errors | `docs/09-implementation/backend/A02-service-interface-sheet-2026-12-03.md` §4–§5, §11 |
| 2 | Job state machine + UI mapping | `docs/09-implementation/backend/C01-D01-E01-schema-inputs-2026-12-07.md` §3 |
| 3 | Core-slice tables, keys, tenant FKs, indexes | `docs/09-implementation/backend/B03-migration-plan-2026-12-07.md` §2, §4, §6 |
| 4 | Actual DDL | `backend/alembic/versions/0001_core_identity.py`, `0002_documents_pages.py`, `0003_ocr_jobs_results.py` |
| 5 | What was tested, and what was not | `docs/09-implementation/evidence-index/2026-12-07-B03-B04-pytest.md` |

## 3. Specific questions needing a decision (not assumptions)

1. **`R-08` — identity model authorship.** The draft puts `accounts`, `users`, `roles`, `role_permissions`, `memberships` in `backend/app/modules/users/models.py`. Do you author these instead, or accept the data-layer draft with your review of the semantics?
2. **`users.oidc_subject` (D4).** Is a single `oidc_subject` column the right identity key before the OIDC provider is chosen, or should the column be deferred?
3. **Role vocabulary (Q14/D1).** `role_permissions.action` currently allows exactly the frontend's seven actions (`view, create, edit, delete, submit, cancel, archive`). Is that the backend vocabulary, or does it need remapping?
4. **Tenant enforcement.** The draft uses composite FKs `(document_id, account_id) → documents(id, account_id)` etc. Do you accept schema-level tenant consistency, in addition to service checks?
5. **Name uniqueness (`F-A04-01`).** Two partial unique indexes handle root vs folder names (PostgreSQL treats NULL parents as distinct). Confirm this is the intended uniqueness rule.
6. **Soft delete/purge.** `trashed_at` only; purge is a later transaction inserting `object_deletions` first. Confirm the sequencing with the storage saga.
7. **Job states.** Five internal states (`pending, queued, processing, completed, failed`); `needs_review` is derived from `review_state`, never stored as a job state. Confirm this mapping for the frontend adapter.
8. **`max_attempts = 3`** is illustrative and currently a column default. Tell me the approved value or say "leave unapproved, set no policy".
9. **Upload limits (M-13).** No size/MIME/page limit is hard-coded. Confirm the server contract owner and values.
10. **`result_schema_version` (E01).** Per job or per page? The draft omits it until you decide.
11. **Cross-account role assignment (F-B03-01).** `memberships.role_id` is a plain FK, so a membership in account A can reference a custom role owned by account B. The composite-FK pattern used for documents cannot express "same account **or** system role". Do you want a service-layer check, a trigger, or a restructure so system roles are also account-scoped?
12. **Role-key case rule (F-B03-02).** Account roles are unique case-sensitively (`key`), while system roles are unique case-insensitively (`lower(key)`). Should both be case-insensitive, or both case-sensitive?
13. **Identity test coverage (F-B03-03).** The draft has no tests for duplicate system roles, the action CHECK, membership status, or RESTRICT-on-delete; only the email test touches revision `0001`. Should the draft gain those tests now, or only after `R-08` is resolved (the table may move to you)?
14. **Document/folder ownership (F-B03-04).** `owner_user_id` only references the global `users` table, so an owner need not be a member of the row's account. Should upload/move enforce membership in the service, or do you want a stronger constraint?
15. **Folder cycles (F-B03-05).** The schema rejects only `parent_id = id`; `A → B → A` is accepted. Confirm the recursive check belongs in the folder-move service.
16. **Folder-scoped date index (F-B03-06).** There is no `(account_id, folder_id, updated_at)` index, so a folder listing sorted by last-modified may not use an index. Tell me the actual query shape before I add one.
17. **`0002` test coverage (F-B03-07).** Folder self-parent, duplicate folder names, owner cross-account, folder cycles and CASCADE-on-purge are untested. Add them now or after the review?
18. **Result ↔ job ↔ document consistency (F-B03-08).** `page_results` can point at job J and a different document in the same account. Do you want a `(job_id, document_id) → ocr_jobs(id, document_id)` composite FK, or a service check?
19. **Raw-output immutability (F-B03-09).** "Raw text is never updated" is enforced only by the service. Do you want a DB trigger/privilege, or is a documented service guarantee enough for the MVP?
20. **Retry bounds (F-B03-10).** `max_attempts` has no positivity CHECK and `attempt_count <= max_attempts` is not enforced. Add the checks, or leave them to the worker service?
21. **Phantom attempts (F-B03-11).** `page_results.attempt_number` is not tied to an `ocr_job_attempts` row. Add the composite FK, or keep it service-enforced?
22. **`0003` test coverage (F-B03-12).** Lease fencing, stale-lease recovery, `max_attempts`, job↔document mismatch and CASCADE-on-delete are untested. Add them now or after `D3`?

### 3.1 Findings from the student's own review of revisions `0001`–`0003` (recorded, not fixed)

| ID | Finding | Evidence | Proposed handling |
|---|---|---|---|
| F-B03-01 | A membership can reference another account's custom role; no schema rule binds `memberships.role_id` to the membership's `account_id` | `0001_core_identity.py:106-114`; `A04` treats role assignment as same-account | Decide with Kimheang: service check, trigger, or account-scoped system roles |
| F-B03-02 | Account roles are case-sensitive but system roles are case-insensitive | `uq_roles_account_id_key` vs `uq_roles_system_key` | Pick one rule before merge |
| F-B03-03 | Revision `0001` has one real constraint test (email); system-role uniqueness, action CHECK, membership status and RESTRICT deletes are untested | `tests/test_core_schema.py` | Add tests after `R-08`, or now if the models stay |
| F-B03-04 | `documents.owner_user_id` / `folders.owner_user_id` only reference global `users`; the owner need not be a member of the row's account | `0002_documents_pages.py:40-41,94-96` | Service membership check on upload/move |
| F-B03-05 | Folder cycles longer than self-reference (`A → B → A`) are accepted by the schema | `0002_documents_pages.py:49` | Recursive check in the folder-move service |
| F-B03-06 | No `(account_id, folder_id, updated_at)` index, so folder listings sorted by last-modified may not use an index | `0002_documents_pages.py:114-129` | Confirm the real query with Kimheang before adding |
| F-B03-07 | `0002` coverage is partial: folder self-parent, duplicate folder names, owner cross-account, cycles and CASCADE-on-purge are untested | `tests/test_core_schema.py` | Extend after review |
| F-B03-08 | `page_results` can reference job J (document A) and a different document B in the same account; nothing ties `page_results.document_id` to `ocr_jobs.document_id` | `0003_ocr_jobs_results.py:132-143` | Add a composite job/document FK or a service check |
| F-B03-09 | Raw-text immutability is service-only; no trigger/privilege prevents `UPDATE page_results` | `0003_ocr_jobs_results.py` (no trigger in any revision) | Decide whether DB enforcement is required for the MVP |
| F-B03-10 | `max_attempts` has no positivity CHECK and `attempt_count <= max_attempts` is unenforced | `0003_ocr_jobs_results.py:64` | Add checks or document service-only enforcement |
| F-B03-11 | `page_results.attempt_number` is not tied to an actual attempt row | `0003_ocr_jobs_results.py:126-131` | Composite FK to attempts, or service check |
| F-B03-12 | `0003` coverage is partial: lease fencing, stale-lease recovery, `max_attempts`, job↔document mismatch and CASCADE-on-delete are untested | `tests/test_core_schema.py` | Extend after `D3` |

These are **not fixed** in the draft: `R-08` may move the identity tables to Kimheang, `D3` must decide the queue mechanism, and the review may reshape all three revisions.

## 4. What is NOT being asked

- No HTTP route, auth policy, rate limit or API contract is in this draft.
- No D1–D9 decision is resolved by the draft; D5/D7-dependent columns are nullable/unchecked.
- No approval of the 22-entity model beyond the 11-table core slice.
- No request to merge; the draft exists only as local checkpoint commits (`df6a29d`, `4f5ac7a`) on an unpushed feature branch.

## 5. How to inspect locally

```powershell
cd E:\Thesis\SmartOCR\smartocr\backend
# requires a disposable PostgreSQL; do not use a shared database
$env:SMARTOCR_TEST_DATABASE_URL='postgresql+psycopg2://<user>@<host>:<port>/<db>'
python -m pytest -q
python -m alembic upgrade head
python -m alembic check
```

Expected from the recorded run: 25 passed (7 B02 + 4 migration + 14 schema), `alembic check` reports no drift. A run without the variable reports `2 passed, 23 skipped` — not a pass.

## 6. After the review

- If the draft is accepted: commit revisions `0001`–`0003`, open a PR against the approved base, and close `B-04`/`R-08` with your recorded review.
- If identity models change: revision `0001` is rewritten (not amended), and the B04 matrix is re-run.
- If the schema is rejected: the draft is discarded; the A03/A04 design is updated first.
