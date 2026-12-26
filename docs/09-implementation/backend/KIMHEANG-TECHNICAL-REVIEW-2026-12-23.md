# Kimheang technical review — decisions and gap analysis (2026-12-23)

| Field | Value |
|---|---|
| Source | `SmartOCR Backend — Technical Review and Integration Decisions`, sent by Moeng Kimheang (@Kimheang-code-IT) on 2026-12-23 in reply to the 2026-12-07 schema request and the 2026-12-17 integration handoff |
| Transcribed by | AI under `DEC-29`; the source text is the owner's file. The student must re-read it against this table |
| Status | **Conditional technical agreement.** "Not unconditional approval to merge or deploy"; ADR-003, schema fixes, source review, migration verification and real integration testing remain |
| Scope | Answers `B-02`, `B-04`, `B-05`, `B-06`, `B-08`, `B-11`, `D3`, `D5`, `R-08`, plus corrections |

This file records what he decided and what the code currently does about it. It
is not a new design. Nothing here is marked **Verified** beyond the test run
named in §3.

## 1. Decisions, as given

### 1.1 Schema (`B-04`, `R-08`)

1. Keep `accounts`, `users`, `roles`, `role_permissions`, `memberships`; review semantics together; he implements auth on them.
2. OIDC identity = issuer **and** subject (subject alone is not global).
3. Explicit resource-based backend permissions; the 7 frontend actions stay UI categories with a mapping.
4. Accept composite tenant FKs + service-level authorization.
5. Separate root-level and folder-level name uniqueness; same name allowed in different folders.
6. Accept `trashed_at` + a **durable object-deletion queue**.
7. Internal job states `pending/queued/processing/completed/failed`; `needs_review` derives from `review_state`.
8. Three total attempts as the initial configurable MVP policy.
9. Upload limits (his): PDF, JPEG, PNG, WEBP; 20 MiB; 50 PDF pages; confirm by integration/performance testing.
10. Store the **result schema version per OCR job**; all page results must conform.
11. Workspace roles account-scoped with membership-role consistency through composite FKs; platform roles separate.
12. Case-insensitive role-key uniqueness consistently.
13. Add missing identity constraints and authorization tests before merging.
14. Ownership through DB references + active-membership check at service level.
15. Recursive cycle prevention in the folder move, including concurrent moves.
16. Indexes from the real account-scoped queries, verified with execution plans.
17. Add missing ownership, uniqueness, cycle and deletion tests.
18. Composite FKs so page results cannot reference the wrong document.
19. Raw OCR immutability: append-only, DB protection, service validation.
20. CHECK constraints: positive `max_attempts`, valid `attempt_count`.
21. Page results must reference an existing job attempt via composite FKs.
22. OCR integrity tests now; lease/worker tests after ADR-003 approval.
23. Lease fields required whenever a job is `processing`.
24. One pending/queued/processing job per document (partial unique index).
25. Page results reference `document_pages` via composite FKs.
26. Keep the bare account-ID key prefix; standardize builder, constraints, adapter and docs.
27. `delete` returns **no value**; deleting a missing object succeeds; failures raise typed errors.

### 1.2 Service/API contracts (`B-05`)

- Q1 `ActorContext` only from verified credentials + active membership.
- Q2 standard domain-error → HTTP mapping.
- Q6 **cursor pagination**, default 20, max 100.
- Q7 `Idempotency-Key` header for OCR submissions.
- Q10 the six frontend document statuses (accepted).
- Q14 platform roles separate from workspace roles; explicit permissions.
- Q18 202 for async operations, 204 for empty completed operations.
- Cross-module reads: an **approved membership interface** keeping the same-transaction locking.
- Foreign/unauthorized resources → 404.
- Remaining A02 questions still to review against the full sheet.

### 1.3 OCR queue and results (`D3`, `D5`)

- PostgreSQL-backed asynchronous queue for the MVP.
- Worker: atomic claim, lease renewal/expiry recovery, fencing, idempotent persistence, bounded retries with **exponential backoff**, permanent/transient classification, duplicate-active-job protection.
- Initial config: 3 attempts, 120 s per-page inference timeout, 180 s lease, 30 s renewal.
- He writes the inference adapter, the PDF/image `PageSource` renderer and one real versioned sample response.
- Recorder persists `document_pages` and `page_count` **transactionally before** page results.
- All-or-nothing result publication; on success `review_state='pending'` in the same transaction.
- **ADR-003 must be finalized with team and supervisor** before the architecture counts as approved.

### 1.4 R2 and corrections (`B-06`, `B-11`)

- `boto3` for the adapter (no custom signer).
- He owns bucket + credentials; the adapter is ours, against the agreed `StoragePort`.
- Private bucket, scoped credentials, `.env.example` placeholders, account-isolated keys, validated types/sizes, timeouts, typed errors, short-lived presigned URLs after authorization, contract tests, real R2 tests, dry-run orphan reconciliation.
- `page_corrections` append-only, with original output, user, timestamp and version; optimistic version check; conflict on stale version; finalize schema + API first.

### 1.5 Process (`B-02`, `B-06`, `B-08`)

- `develop` integrates, `main` releases.
- Merge `origin/develop` into `feature/49-backend-foundation`, run the full suite, push, **open the PR against `develop`**.
- No provisional migrations merged or applied to a shared database before the schema review and fixes.
- Conventions agreed in principle: Python ≥3.11, FastAPI, sync SQLAlchemy/psycopg2, PostgreSQL 16, Alembic, split pytest, Docker/Compose, boto3.
- Integrate the DB test runner into CI after reviewing it; destructive tests only on disposable databases.

## 2. Gap analysis against `HEAD` (2026-12-23, `8ed25a6`)

| # | Decision | Current code | Action |
|---|---|---|---|
| 1 | Keep identity models | Present | none |
| 2 | issuer + subject | `users.oidc_subject` unique alone; no issuer | **schema change** |
| 3 | backend permissions + mapping | `role_permissions(resource_type, action)` with the 7 actions; no mapping | his implementation; mapping doc |
| 4 | composite tenant FKs | Present | none |
| 5 | root/folder uniqueness | `uq_documents_root_name` / `uq_documents_child_name` (+folders) | none |
| 6 | soft delete + deletion queue | `trashed_at` yes; **no `object_deletions` table**; obligation sink only | **schema + service change** |
| 7 | job states / derived review | `status` CHECK + `review_state` + `derive_status` | none |
| 8 | 3 attempts | default 3 | none |
| 9 | upload limits | policy caller-supplied; no defaults, no page limit | **policy + page-count enforcement** |
| 10 | result schema version | absent | **schema change** |
| 11 | account-scoped roles + composite FK | `roles.account_id` nullable; `memberships.role_id` single-column FK | **schema change** |
| 12 | case-insensitive role key | system roles `lower(key)`; account roles case-sensitive | **index change** |
| 13 | identity/authz tests | some schema tests; authz needs his `Authorizer` | tests after Q14 |
| 14 | ownership + active membership | `require_active_member`, owner checks | none |
| 15 | cycle prevention + concurrency | `move` ancestors + per-account advisory lock | none |
| 16 | indexes + EXPLAIN | indexes exist; no plan evidence | **EXPLAIN tests** |
| 17 | ownership/uniqueness/cycle/deletion tests | S3/S4/S6 DB tests; deletion tests missing | add deletion tests |
| 18 | page result → document FK | present | none |
| 19 | raw OCR immutability | `raw_text` not updated by code; no DB guard | **trigger/privilege + tests** |
| 20 | retry CHECKs | `attempt_count >= 0` only | **CHECKs** |
| 21 | page result → attempt FK | absent | **schema change** |
| 22 | OCR integrity tests | partial; lease tests blocked on ADR | add now / after ADR |
| 23 | lease required while processing | only all-or-none | **CHECK** |
| 24 | one active job per document | no partial unique index | **index** |
| 25 | page result → document_pages FK | absent; `document_pages` unwritten | **schema + recorder** |
| 26 | bare account-ID key prefix | present | document it |
| 27 | delete returns nothing | returns `bool` | **contract + fake + tests + callers** |
| Q6 | cursor pagination 20/100 | offset `PageRequest(page, page_size, max_page_size)` | **contract change across repos/services/tests** |
| Q7/Q18 | header, 202/204 | service takes a key; HTTP layer absent | his routes |
| Q10 | six statuses | `derive_status` | confirm with his mapping |

Two decisions **conflict with implemented shapes** and must be treated as
migrations, not edits: Q6 (offset → cursor) and #27 (`bool` → `None`).

## 3. Verification performed for this record

| Item | Result |
|---|---|
| `origin/develop` merged into the feature branch | Yes, no conflicts (`8ed25a6`); develop's side was 6 docs files + frontend sync |
| Full suite after merge | **480 passed**, 0 failed, 0 skipped on disposable PostgreSQL 16.13 |
| Push | `origin/feature/49-backend-foundation` at the merge commit |
| PR against `develop` | **Not opened** — `gh` CLI is not installed on this machine |

## 4. Next work, in dependency order

1. **Schema slice (B-04 fix set)** — #2, #10, #11, #12, #20, #21, #23, #24, #25, #6 table; one migration + constraint tests; needs his schema sign-off on the DDL.
2. **Contracts slice** — #27 `delete`, Q6 cursor pagination (with his approval of the exact cursor shape), membership interface (§1.2), then update all callers/tests.
3. **Recorder/worker slice** — `document_pages` + `page_count` before results, `review_state='pending'` in-transaction, then D3 claim/renew/recover + backoff after ADR-003 finalization.
4. **R2 adapter** — after #27 and credentials from him.
5. **His deliverables to expect** — `ActorContext`/`Authorizer`, routes/schemas/OpenAPI, inference adapter + renderer + sample response, R2 config, corrections contract, frontend status mapping.

Student-owned and still open: line-by-line review of every AI-drafted slice,
FST wording verification, and the ADR-003 discussion with the team/supervisor.

## 5. Status after the first fix slice (2026-12-23, uncommitted)

Migration `0004` + recorder publication; evidence `evidence-index/2026-12-23-review-fixes-pytest.md`
(**496 passed**). Slice record: `B04-review-fixes-2026-12-23.md`.

| Done in code | Still open |
|---|---|
| #2 issuer+subject; #6 table (not wired); #10 column; #11 composite role FK; #12 role-key case; #20 retry CHECKs; #21 attempt FK; #23 lease CHECK; #24 one-active-job index/Conflict; #25 document_pages FK + recorder `page_count`/`review_state` | #16 EXPLAIN evidence; #19 DB immutability guard; #6 sink wiring + purge; Q6 cursor pagination; #27 `delete` contract; ADR-003 finalization; reviewer sign-off on the DDL |
