# Handoff — Kimheang review request: A02 contracts + B03 core schema (2026-12-07, finalized 2026-12-08)

**From:** Un Vongvechika (@Ladychka)
**To:** Moeng Kimheang (@Kimheang-code-IT)
**Status:** Request for review — **sent by the owner 2026-12-08 16:02; awaiting Kimheang's reply.** Nothing is approved by this document.
**Branch:** `feature/49-backend-foundation` (local only; not pushed, no PR). Schema/tests as of `18acbec`.

## 0. Communication status and final message

### 0.1 Status log

| Date | Event | Evidence |
|---|---|---|
| 2026-12-07 | Draft written | this file, commit `e1e1d44` |
| 2026-12-08 | Owner **authorized sending** (`DEC-13`) | owner instruction, tenth session |
| 2026-12-08 | Final message (§0.2) prepared against the live branch state at `18acbec` | this section |
| 2026-12-08 | **Not sent by the agent — no verified channel available.** `gh` CLI absent (`B-01`); the Gmail connector required re-authentication when queried, so no prior thread with Kimheang and no recipient address could be verified. The agent did not guess an address | session tool output |
| 2026-12-08 15:57 | **Handoff file shared by the owner**: a file named `2026-12-07-Kimheang-schema-review-request.md` appears in the owner's chat transcript. Which revision of the file was shared is not recorded (the committed revision at that time was `68b6592`, which still read "22 questions" in §0.2 while containing 25) | owner-pasted transcript, eleventh session |
| 2026-12-08 16:02 | **Request sent by the owner** to Kimheang (owner's own reworded version of §0.2; text in §0.4). Times as shown in the transcript, local time zone not stated. **Channel not stated** by the owner (chat transcript; the platform is not named). The sent text itself says "25 review questions" | owner-pasted transcript, eleventh session |
| — | **Pending:** Kimheang's reply. Record it here and against `R-08`/`B-05`/`B-04` (blocking B05) and `B-02`/`B-06`. **No decision is approved until he responds**; a read receipt or silence is not approval | — |
| 2026-12-10 | Follow-up message prepared at the owner's request (§0.5): additive context on the two 2026-12-09 mechanism sessions (+97 unit tests, no schema change) and **questions 26–27** (`F-C02-01`, `F-C02-02`), appended to the §3 list. **Prepared, not sent by the agent**; the owner sends it and records date/channel here | this file §0.5 and §3 items 26–27 |
| 2026-12-23 14:15 | **Re-sent by the owner** together with `2026-12-17-integration-handoff.md` (message "this is for ur review kimheang"); which revision was attached is not recorded. Channel and time zone not stated. **Still awaiting Kimheang's reply; nothing approved** | owner-pasted transcript |

### 0.2 Final message (paste-ready; plain text)

```text
Subject: SmartOCR backend — review needed to unblock repository layer (B05)

Hi Kimheang,

The backend data-layer foundation on my local branch feature/49-backend-foundation is
ready for your review. Nothing is merged or pushed. I can't start the repository layer
(B05) until the items below are decided, so I'd appreciate your answers when you can.

What exists (all provisional, AI-assisted, pending my supervisor's confirmation):
- Sync SQLAlchemy engine/session + unit of work (B02).
- 11-table core schema (accounts, users, roles, role_permissions, memberships, folders,
  documents, document_pages, ocr_jobs, ocr_job_attempts, page_results) in 3 reversible
  Alembic revisions (0001-0003).
- 67 tests, all passing on a disposable PostgreSQL 16.13 (2026-12-08): constraints,
  migrations incl. step-by-step downgrade/re-upgrade and upgrades with existing data,
  constraint-name and CHECK-drift checks, and a guard that refuses to run destructive
  tests against any database not explicitly marked disposable.

Decisions needed to unblock B05 (repository layer):
1. R-08 identity models: do you author accounts/users/roles/memberships, or accept my
   draft (backend/app/modules/users/models.py, revision 0001) with your review?
2. A02 service contracts (B-05): please approve or amend the ActorContext/tenant
   context and typed-error registry (A02 sections 4-5, 11) and answer A02 Q1-Q20 -
   at minimum Q1 identity payload, Q2 error codes, Q6 pagination, Q7 idempotency
   header, Q10 exposed job states, Q14 role vocabulary.
3. Schema (B-04): accept the 11-table slice as the baseline, or list required changes.
   Key points: composite tenant FKs (document_id, account_id); 5 internal job states
   with needs_review derived from review_state; memberships can currently reference
   another account's custom role (F-B03-01) - service check, trigger or restructure?;
   page_results is not tied to its job's document or to a real page row (F-B03-08,
   DEF-B03-07) - composite FK or service check?

Repository / tooling:
4. B-02 branch base: origin/develop is 5 commits behind main and lacks frontend/. My
   branch is cut from main. Please merge main into develop, or approve main as the PR
   base, so I can push the branch and open a PR for review.
5. B-06 pytest config: backend/pyproject.toml registers a "db" marker so CI can run
   "pytest -m db" (needs PostgreSQL) and "pytest -m 'not db'" (no DB, ~1 s). Do you
   agree with this convention and the rest of the B01 proposal (Python >= 3.11,
   sync psycopg2, version ranges)?

Can wait (not blocking B05): D3 queue/lease design, D5 OCR output shape, max_attempts,
upload MIME/size limits, retention, and the remaining schema questions in the handoff.

Full detail (25 questions, findings, file references):
docs/09-implementation/handoffs/2026-12-07-Kimheang-schema-review-request.md

Thanks,
Vongvechika
```

### 0.3 What changed from the 2026-12-07 draft

- 2026-12-08 (eleventh session): §0.2 corrected from "22 questions" to "25 questions" after sending; the message actually sent (§0.4) already said 25.

- Removed the obsolete verification statements (18/25 tests; "25 passed / 2 passed, 23 skipped"; checkpoint commits `df6a29d`/`4f5ac7a` as the only references; inspection commands without the B04-R01 guard variables). §5 now reflects the live suite.
- Added the 2026-12-08 review findings Kimheang must decide (`DEF-B03-01`, `DEF-B03-06`, `DEF-B03-07`) to §3 as questions 23–25.
- Added `B-02` (branch base) and `B-06` (pytest `db` marker / B01 conventions) as explicit requests.
- No question 1–22 is obsolete: no schema, model or migration changed since the draft, so every `F-B03-*` finding is still open as written.

### 0.4 Message as actually sent (2026-12-08 16:02, copied from the owner's transcript)

The owner reworded §0.2 before sending. Recorded verbatim so replies can be matched to what Kimheang received.

```text
I've completed the initial backend database foundation for SmartOCR on my local branch feature/49-backend-foundation.
Currently, we have:
SQLAlchemy database engine, session management and unit of work.
11 core database tables.
3 reversible Alembic migrations.
67 passing tests on PostgreSQL 16.13.
Database testing safety guards and migration verification.
The implementation is provisional and AI-assisted, pending supervisor confirmation. Nothing has been pushed or merged yet.
Before I continue implementing the repository layer (B05), I'd like us to agree on the following:
1. Identity models
Should you implement the accounts, users, roles and memberships models, or should we continue using my existing draft after your review?
2. Service contracts
Please review the A02 service contracts, particularly:
ActorContext and tenant context
Authentication identity payload
Error codes
Pagination
Idempotency
OCR job states
User role definitions
3. Database schema
Please review the existing 11-table schema and confirm whether we can use it as our baseline.
There are also two important issues to discuss:
Preventing memberships from referencing custom roles belonging to another account.
Ensuring OCR page results reference the correct document and an existing document page.
4. Git branch strategy
The develop branch is currently five commits behind main and does not contain the frontend directory.
My backend branch was created from main. Should we update develop from main, or use main as the base for my future pull request?
5. Backend development conventions
Please confirm whether you agree with:
Python 3.11 or newer
Synchronous SQLAlchemy and psycopg2
PostgreSQL 16
Separate database and non-database pytest execution using the db marker
The first three decisions are the main blockers for my repository implementation.
Other decisions, including the OCR job queue, worker leases, OCR output format, retry limits and document storage policies, can be discussed afterward.
I've also prepared a detailed technical handoff containing 25 review questions, findings and implementation references. I'll share that file separately for your review.
Please let me know your thoughts so I can continue with the repository layer and subsequent document storage and OCR worker implementation.
```

Differences from §0.2 that matter for tracking replies:

- Item 3 names the two cross-tenant issues in plain words (`F-B03-01`; `F-B03-08`/`DEF-B03-07`) but not the composite tenant FKs or the five-state job model with derived `needs_review`; those reach Kimheang only through the handoff file (questions 4 and 7).
- Item 2 lists the A02 topics (Q1, Q2, Q6, Q7, Q10, Q14 plus ActorContext) without the "Q1–Q20" reference.
- Item 5 adds **PostgreSQL 16** as a convention to confirm (not in §0.2; consistent with the only verified environment, 16.13).
- "Can wait" adds document storage policies; same blocking split as §0.2 (items 1–3 block B05).

### 0.5 Prepared follow-up (2026-12-10, PREPARED — NOT SENT)

**Purpose:** the owner asked what to tell Kimheang while the 2026-12-08 request awaits
its reply. This is an *additive* follow-up to the same thread: it reports the two
2026-12-09 mechanism sessions (commits `68d2a6c`…`ce77baa`, +97 unit tests, **no
schema/migration change**), adds questions 26–27 to the §3 list, and repeats the
branch-base point because that is what enables direct code review. Nothing here
supersedes or renumbers the sent request; §0.2/§0.4 remain the historical record of
what was sent (correctly stating 25 questions).

```text
Subject: SmartOCR backend — follow-up on the review request (2 new questions)

Hi Kimheang,

A short follow-up to my Tuesday request — nothing here replaces it; it just adds what
happened since, and two new questions (26-27) at the bottom.

While waiting for your review I kept building only things that don't depend on your
pending answers:
- a private-storage port (put/get/head/delete) with an in-memory fake for testing
- the opaque, account-prefixed object-key format (no filename, no traversal)
- upload intake checks: content sniffing, SHA-256 and size accounting
- the staged upload step: object stored first, DB commit second, and the object is
  removed if the commit fails
- the five-state job table (pending -> queued -> processing -> completed | failed) as
  pure functions, plus bounded retry-backoff helpers
- page-result validation before anything is persisted (1-based pages, strict UTF-8,
  untrusted output)

None of it decides anything that's yours to decide: allowed file types and size
limits, retry values, the idempotency header and presigned access are all still open —
they are passed in as parameters, not constants.

Two new questions to add to the list:
26. Object-key prefix: my A02 §8 sketch wrote accounts/{account_id}/..., but the
migration CHECK I actually wrote requires the key to start with the bare
{account_id}/... . The mechanism code follows the migration. Which shape do you want?
27. A02 §8 says storage delete returns a bool with "missing object is success". I
implemented it as: True = an object was removed, False = nothing existed, both are
success, and failure raises an error. Orphan cleanup later depends on this reading —
confirm or amend?

Status, honestly: 134 tests pass without a database; the schema and migrations are
unchanged since the request (last run against a real PostgreSQL: 67 passed, on
2026-12-08). Everything is still provisional, AI-assisted and pending supervisor
confirmation, and still only on my local branch — nothing pushed or merged. Your
branch-base answer (merge main -> develop, or approve main as the PR base) is also
what would let me push so you can read the code directly.

The answers that unblock me most are unchanged: identity models (R-08), the A02
contracts (Q1, Q2, Q6, Q7, Q10, Q14), the 11-table schema baseline, and the pytest db
marker convention.

Thanks,
Vongvechika
```

Differences from §0.4 that matter for tracking replies:

- Purely additive: questions 26–27 (from `F-C02-01`/`F-C02-02`, raised by the
  2026-12-09 mechanism work) extend the sent request's 25; no earlier question is
  re-asked or renumbered.
- The work summary names only what is already documented in the two 2026-12-09
  records (`C02-C03-storage-intake-utilities`, `C04-D01-E01-mechanisms`); it makes no
  approval, verification or completion claim beyond "unit tests pass".
- The branch-base point is repeated deliberately (B-02): pushing the branch is what
  turns his review from document-review into code-review.


## 1. Why this request exists

Phase A (A01–A05) and the B01/B02 foundation are drafted, but two design approvals are still open and block merging:

- `B-05` — the service-interface sheet (A02 §4–§11) is not agreed.
- `B-04` — the physical schema has not been reviewed; `R-08` (who authors the identity models) is also open.

To make the review concrete, B03/B04 were implemented as an **unapproved provisional draft** (11 tables, 3 reversible migrations; originally 18 schema tests, now 67 tests in the suite after the 2026-12-08 B04 hardening) under `DEC-09`. The draft is preserved only as local checkpoint commits and must not be merged or applied to a shared database until this review happens.

## 2. What to review (in order)

| # | Item | Location |
|---|---|---|
| 1 | Identity/tenant context and typed errors | `docs/09-implementation/backend/A02-service-interface-sheet-2026-12-03.md` §4–§5, §11 |
| 2 | Job state machine + UI mapping | `docs/09-implementation/backend/C01-D01-E01-schema-inputs-2026-12-07.md` §3 |
| 3 | Core-slice tables, keys, tenant FKs, indexes | `docs/09-implementation/backend/B03-migration-plan-2026-12-07.md` §2, §4, §6 |
| 4 | Actual DDL | `backend/alembic/versions/0001_core_identity.py`, `0002_documents_pages.py`, `0003_ocr_jobs_results.py` |
| 5 | What was tested, and what was not | `docs/09-implementation/evidence-index/2026-12-08-B04-T28-pytest.md` (latest, 67 passed), `2026-12-08-B04-R05-pytest.md`, `2026-12-08-B04-R01-pytest.md`; gaps in `backend/B04-verification-review-2026-12-08.md` |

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
23. **`processing` without a lease (DEF-B03-01, added 2026-12-08).** The schema allows `status = 'processing'` with no lease columns set, so such a job is invisible to stale-lease recovery. Add a CHECK tying `processing` to a lease, or leave it to `D3`?
24. **One in-flight job per document (DEF-B03-06 / Q-B03-01, added 2026-12-08).** The schema permits N concurrent jobs for one document. Is "at most one pending/queued/processing job per document" a product rule (partial unique index), or are concurrent jobs allowed?
25. **Page result without a page row (DEF-B03-07, added 2026-12-08).** `page_results` need not match a real `document_pages` row. Composite FK `(document_id, page_number) → document_pages`, or service check (depends on `D5`)?
26. **Object-key prefix (`F-C02-01`, added 2026-12-10).** A02 §8 sketches `accounts/{account_id}/documents/...`, while the implemented provisional CHECK `storage_key_prefix` (revision `0003`) requires the bare `{account_id}/...` prefix; the 2026-12-09 key utility follows the migration. Which shape do we standardize on? (The losing side changes — the CHECK or the utility.)
27. **Storage `delete` bool meaning (`F-C02-02`, added 2026-12-10).** A02 §8 specifies `delete → bool` with "idempotent: missing object is success" but does not define the bool. Implemented as: True = an object was removed, False = nothing existed, **both are success**; failure raises. C06 orphan reconciliation depends on this reading — confirm or amend.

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
- No request to merge; the draft exists only as local checkpoint commits on an unpushed feature branch (schema `df6a29d`; tests through `18acbec`). Pushing for review waits on `B-02`.

## 5. How to inspect locally

The branch is not pushed, so this works only after `B-02` is settled and the branch is shared. Destructive tests are guarded (B04-R01): the database must be a freshly created, operator-marked disposable database on a loopback server.

```powershell
# 1. Operator, once per run (never a shared database):
#    CREATE DATABASE smartocr_review_test;
#    ALTER DATABASE smartocr_review_test SET smartocr.test_disposable = 'yes';
#    ALTER DATABASE smartocr_review_test SET smartocr.test_provisioned_at = '<ISO-8601>';
cd E:\Thesis\SmartOCR\smartocr\backend
$env:SMARTOCR_TEST_DATABASE_URL='postgresql+psycopg2://<user>@127.0.0.1:<port>/smartocr_review_test'
$env:SMARTOCR_TEST_ALLOW_DESTRUCTIVE='yes'
python -m pytest -q            # recorded 2026-12-08: 67 passed
python -m pytest -q -m "not db"  # no database needed: 35 passed
```

Recorded results (2026-12-08, PostgreSQL 16.13, Python 3.13.5): 67 passed; `-m db` 32; `-m "not db"` 35. Without the variables: 37 passed, 30 skipped — a skip is not a pass. Evidence: `evidence-index/2026-12-08-B04-T28-pytest.md`.

## 6. After the review

- If the draft is accepted: commit revisions `0001`–`0003`, open a PR against the approved base, and close `B-04`/`R-08` with your recorded review.
- If identity models change: revision `0001` is rewritten (not amended), and the B04 matrix is re-run.
- If the schema is rejected: the draft is discarded; the A03/A04 design is updated first.
