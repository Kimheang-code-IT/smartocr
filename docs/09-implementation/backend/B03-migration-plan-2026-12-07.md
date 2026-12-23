# B03 — Baseline migration and core ORM mapping: PLAN (execution blocked)

## 1. Identification

| Field | Value |
|---|---|
| Record ID | B03 (plan) |
| Title | Alembic baseline, core-slice ORM mapping and revision map |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-07 |
| Issue / requirement | #49, #50 — issue text **UNVERIFIED** |
| Phase / week | P4 Week 9 (foundation) |
| Status (design) | **Proposed** — core slice definition for review |
| Status (implementation) | **In progress — provisional draft implemented** (2026-12-07, `DEC-09`); not approved, not merged |
| Status (verification) | **Passed for stated tests** — 18 migration/schema tests on PostgreSQL 16.13; not CI, not staging |
| Branch / commit / PR | `feature/49-backend-foundation`; locally committed 2026-12-08 as `df6a29d` (C9 checkpoint; still an **unapproved provisional draft**); no PR, not pushed |
| Reviewers | **Required before execution:** Kimheang (schema/identity), Sokry (SDD consistency). Student Module 2 review recorded 2026-12-08 (§11); no status change, and student understanding is **not yet demonstrated** |

**Why this started as a plan and not code:** V2 §Dependency map says B03/B04 may continue only as *migration planning* while the affected schema is unreviewed, and "do not freeze unresolved schema". `B-04` (approved physical schema) and `R-08` (who authors identity models) are still open. On 2026-12-07 the student owner directed implementation of this plan as a **provisional, uncommitted draft** (`DEC-09`) so the review has concrete DDL to inspect. The draft is not approval and may be rewritten before merge; see §10.

**Scope:** revision granularity, file layout, dependency order, Alembic conventions, upgrade/downgrade policy and the B04 test matrix.
**Non-scope:** executing DDL, writing model classes, choosing unapproved limits, D1–D9 decisions.

---

## 2. Core slice for M2 (Week 9)

V2 §5: "Build core account/document/job/result slice first and incrementally migrate later features." A03 already proposes 22 entities (A03 §5); only these 11 belong to the M2 slice:

| Revision | Tables | Why in the core |
|---|---|---|
| `0001_core_identity` | `accounts`, `users`, `roles`, `role_permissions`, `memberships` | every tenant row references an account; the document/job slice cannot enforce tenant safety without it |
| `0002_documents_pages` | `folders`, `documents`, `document_pages` | the upload/list/purge path and page ordering |
| `0003_ocr_jobs_results` | `ocr_jobs`, `ocr_job_attempts`, `page_results` | the Week 11 checkpoint path and immutable raw results |

Explicitly **out of the core slice**:

| Entity | Reason | Enters when |
|---|---|---|
| `document_languages` | D5 provisional | D5 decided |
| `extracted_fields`, `corrections` | F01/E03 contracts and optimistic concurrency still open | E03/F02 reviewed |
| `object_deletions`, `idempotency_keys` | C04/D02 saga and key semantics not agreed | C04/D02 reviewed |
| `api_keys`, `api_key_scopes`, `api_usage`, `quota_policies`, `usage_counters` | Kimheang's developer platform; A03.OP1/A04.OP1 review required | developer API increment |
| `audit_events` | needs the approved allowlist/retention policy (A04.OP1) | operational increment |

---

## 3. File layout (following `backend/README.md:40-54`)

```text
backend/
├── alembic.ini
├── alembic/
│   ├── env.py                 # reads DATABASE_URL from app settings, never hard-coded
│   ├── script.py.mako
│   └── versions/
│       ├── 0001_core_identity.py
│       ├── 0002_documents_pages.py
│       └── 0003_ocr_jobs_results.py
└── app/
    ├── db/
    │   ├── base.py            # exists (naming convention)
    │   └── models.py          # imports every model module for Alembic metadata
    └── modules/
        ├── users/models.py        # Account, User, Role, RolePermission, Membership
        ├── documents/models.py    # Folder, Document, DocumentPage
        └── ocr/models.py          # OcrJob, OcrJobAttempt, PageResult
```

Cross-module FKs are declared with **table-name strings**, not Python imports, so the module boundary stays intact (`backend/README.md:58-64`) and Alembic still sees one metadata object.

**Ownership caveat (`R-08`):** `users/models.py` holds tables whose *business module* is Kimheang's. PostgreSQL/SQLAlchemy ownership is Vongvechika's (`TEAM_ROLES.md`), but "who authors the identity models" is unresolved. This plan assumes Vongvechika authors the DDL and Kimheang reviews the identity semantics. If Kimheang writes them instead, revisions `0001` must be replaced, not extended — hence the plan is not executed yet.

---

## 4. Revision map and dependency order

Creation order is FK order; each revision only creates tables whose parents already exist.

| Order | Table | Depends on |
|---|---|---|
| 1 | `accounts` | — |
| 2 | `users` | — |
| 3 | `roles` | `accounts` (nullable for system roles) |
| 4 | `role_permissions` | `roles` |
| 5 | `memberships` | `users`, `accounts`, `roles` |
| 6 | `folders` | `accounts`, `users`, self |
| 7 | `documents` | `accounts`, `users`, `folders` |
| 8 | `document_pages` | `documents` |
| 9 | `ocr_jobs` | `accounts`, `documents` |
| 10 | `ocr_job_attempts` | `ocr_jobs` |
| 11 | `page_results` | `ocr_jobs`, `documents` |

### 4.1 Downgrade policy

- Every revision has a real `downgrade()` that drops only its own tables, in reverse order.
- `0001` downgrade drops `memberships → role_permissions → roles → users → accounts`.
- No data-preserving downgrade is promised; the plan is reversible only for empty/test databases. This must be stated in the migration docstring and in B04 evidence.
- No destructive change may be applied to an environment containing real documents.

---

## 5. Alembic conventions

| Convention | Proposal |
|---|---|
| URL source | `alembic/env.py` calls `get_settings()`; `alembic.ini` contains no password and no real URL |
| Metadata | `target_metadata = Base.metadata` after `import app.db.models` |
| Naming | `Base` naming convention (already in `app/db/base.py`) — `pk_/fk_/uq/ck/ix_` |
| IDs | `sa.Uuid` (PostgreSQL `uuid`), generated application-side (`uuid4`), so the DB does not need `pgcrypto` |
| Time | `sa.DateTime(timezone=True)`, server defaults `sa.text("now()")` |
| Enums | `TEXT` + named `CHECK`, never PostgreSQL `ENUM` (A03 §4) |
| Money | none in the core slice |
| Partial indexes | `postgresql_where=sa.text(...)` is required; autogenerate will not infer the predicate |
| Expression index | `uq_users_email_lower` uses `sa.text("lower(email)")`; must be written manually if autogenerate omits it |
| Composite FKs | Must be verified manually; autogenerate reliably emits single-column FKs and can miss `(id, account_id)` uniqueness |
| Autogenerate | Used only to draft; every statement is reviewed against this plan before commit |

**Required composite uniqueness** (A03 §10.3): `documents (id, account_id)`, `folders (id, account_id)`, `ocr_jobs (id, account_id)`, `extracted_fields (id, document_id)`. A child FK that carries `account_id` must reference the composite pair, not just the id.

---

## 6. Per-table decisions B03 will implement (references only)

The authoritative constraint list is **A04 §3** — this plan does not repeat it. The following items are the ones most likely to be implemented wrongly:

1. **Root-name uniqueness (`F-A04-01`).** Two partial unique indexes on `documents` (`WHERE folder_id IS NOT NULL` and `WHERE folder_id IS NULL`) and on `folders.parent_id`; a plain unique index does not work because PostgreSQL treats NULLs as distinct.
2. **System-role uniqueness (`F-A04-02`).** `roles.key` unique per account **plus** a partial unique index `WHERE account_id IS NULL`.
3. **Composite tenant FKs (`F-A03-04`).** `ocr_jobs (document_id, account_id) → documents (id, account_id)`, `page_results (job_id, account_id) → ocr_jobs (id, account_id)` and `(document_id, account_id) → documents (id, account_id)`.
4. **`role_permissions.action`** must match the seven actions in `frontend/lib/types.ts:44-51`; the vocabulary itself is `Q14`/`D1` and must not be declared final.
5. **`documents.review_state`** CHECK on the three proposed values; `needs_review` is not a value.
6. **`ocr_jobs.status`** CHECK on the five A02 §9 values; `lease_*` fields are all-or-none (`ck_ocr_jobs_lease_all_or_none`).
7. **Unapproved values stay out of the DDL** (A04 §7): no max upload size, no `max_attempts = 3` as a hard-coded policy, no lease length, no retention days, no quota numbers. Where a default is unavoidable, the plan marks it `PROVISIONAL` in the migration comment and the data dictionary.

---

## 7. B04 verification plan (not run)

All tests run against a disposable PostgreSQL 16+ database; never against a shared/staging database.

| ID | Scenario | Maps to |
|---|---|---|
| T-B04-01 | `alembic upgrade head` on an empty database | B04.02 |
| T-B04-02 | `alembic current` equals head; `alembic heads` has one head | B04.03 |
| T-B04-03 | Autogenerate produces no diff after upgrade | B03.06 |
| T-B04-04 | `alembic upgrade head --sql` inspected; no unapproved constant appears | B03.03 |
| T-B04-05 | Two documents at the account root with the same name are rejected | F-A04-01 |
| T-B04-06 | Duplicate `(account_id, idempotency_key)` job is rejected | A04 §5.3 |
| T-B04-07 | A document referencing another account's folder is rejected by the composite FK | A04 §5.1 |
| T-B04-08 | A job referencing another account's document is rejected | A04 §5.1 |
| T-B04-09 | `documents.size_bytes <= 0`, invalid `review_state`, invalid `ocr_jobs.status` are rejected | A04 |
| T-B04-10 | `document_pages.page_number < 1` is rejected | A04 |
| T-B04-11 | Duplicate `(job_id, page_number, attempt_number)` result is rejected | A04 |
| T-B04-12 | Transaction rollback leaves no partial rows | B04.05 |
| T-B04-13 | `alembic downgrade base` then `upgrade head` on the disposable DB succeeds | B04.06 |
| T-B04-14 | Fixture account/user/document/job inserted and read back with UTC timestamps | B04.01 |

Negative-path tests are mandatory; a green upgrade alone is not acceptance.

---

## 8. Risks

| Risk | Mitigation |
|---|---|
| Autogenerate drift (expression/partial indexes, composite FKs) | Review generated SQL line by line; T-B04-03 catches drift the other way |
| Freezing unapproved values (limits, retry counts) | A04 §7 checklist in the review; `PROVISIONAL` comments |
| Identity ownership dispute | Gate `0001` on `R-08`; do not start `0002+` if `0001` may be replaced |
| `DATABASE_URL` leaked into `alembic.ini` | env.py reads settings; `.env` git-ignored; no credentials in Git |
| Irreversible downgrade expectations | Documented as reversible for empty/test DBs only |
| Schema conflicts with the live Eraser ERD (`B-03`) | Reconciliation still pending; this plan explicitly does not claim ERD parity |

---

## 9. Execution gate (what must be true before code)

- [ ] `B-04` closed: the core-slice entity/constraint set reviewed by Kimheang.
- [ ] `R-08` resolved: identity model authorship agreed.
- [ ] D5/D7-dependent columns remain excluded (already planned).
- [ ] Student can explain every table and constraint in A04 §3 unaided.
- [ ] Academic authorization for AI-assisted implementation recorded (`B-09`) — currently only the B01/B02 student go-ahead exists (`DEC-08`).

Until all are true, the schema remains **unapproved**. On 2026-12-07 the student owner directed a provisional draft anyway (`DEC-09`); see §10 for exactly what was built and what remains unverified.

---

## 10. Provisional implementation record (2026-12-07)

### 10.1 Files actually produced

| File | Purpose |
|---|---|
| `backend/alembic.ini` | Alembic config, **no URL** (read from settings or caller) |
| `backend/alembic/env.py` | Metadata wiring; caller-provided URL wins over `DATABASE_URL` |
| `backend/alembic/script.py.mako` | Revision template |
| `backend/alembic/versions/0001_core_identity.py` | accounts, users, roles, role_permissions, memberships |
| `backend/alembic/versions/0002_documents_pages.py` | folders, documents, document_pages |
| `backend/alembic/versions/0003_ocr_jobs_results.py` | ocr_jobs, ocr_job_attempts, page_results |
| `backend/app/db/mixins.py` | created/updated timestamp mixins |
| `backend/app/db/models.py` | metadata registry (imports every model module) |
| `backend/app/modules/users/models.py` | identity ORM models (`R-08` caveat in the docstring) |
| `backend/app/modules/documents/models.py` | folder/document/page ORM models |
| `backend/app/modules/ocr/models.py` | job/attempt/result ORM models |
| `backend/tests/test_migrations.py` | upgrade/head/drift/downgrade tests |
| `backend/tests/test_core_schema.py` | 14 constraint/tenant-negative tests |
| `backend/tests/conftest.py` | `migrated_engine` fixture (upgrade → test → downgrade base) |

### 10.2 Deviations from the plan and why

| Deviation | Reason |
|---|---|
| Check constraints are declared with the **short** suffix (`name="status"`), not `name="ck_ocr_jobs_status"` | Alembic applies the metadata naming convention to `CheckConstraint` names, so the long form produced `ck_ocr_jobs_ck_ocr_jobs_status`; the short form yields the intended `ck_ocr_jobs_status` |
| `users` email shape check uses `position('@' IN email) > 1` | The first draft checked for `/`, which no email contains; the test caught it |
| `result_schema_version` is **not** in the DDL | E01 §4.1 leaves per-job vs per-page unresolved; adding it would pre-empt the review |
| `document_languages`, `object_deletions`, `idempotency_keys`, `extracted_fields`, `corrections` and the developer/audit tables are absent | Planned later increments (B03 §2); the test asserts they are absent so scope creep is visible |
| No ORM `relationship()` objects | Cross-module relationships would couple the modules; repositories will join explicitly |
| `alembic.ini` has no `sqlalchemy.url` | Avoids a credential in Git and lets pytest inject the disposable test URL |

### 10.3 Tests actually executed

Environment: Windows, Python 3.13.5, pytest 9.0.2, SQLAlchemy 2.0.46, Alembic 1.18.3, PostgreSQL 16.13 (disposable cluster, port 5434, deleted afterwards).

```powershell
cd E:\Thesis\SmartOCR\smartocr\backend
$env:SMARTOCR_TEST_DATABASE_URL='postgresql+psycopg2://postgres@localhost:5434/smartocr_b03_test'
python -m pytest -q
# 25 passed in 17.19s   (exit 0)
```

The 25 = 7 B02 session tests + 4 migration tests + 14 core-schema tests. B03/B04-specific: **18 passed**.

Without a database configured: `2 passed, 23 skipped` (exit 0) — skips explicit, not passes.

Evidence: `evidence-index/2026-12-07-B03-B04-pytest.md`.

### 10.4 What the tests do and do not prove

Proved: upgrade from empty; one head; ORM↔DDL drift check; downgrade-to-base and re-upgrade; root-name uniqueness incl. case-insensitivity; same name in different folders; case-insensitive email uniqueness; cross-account folder FK rejection; cross-account job FK rejection; duplicate job intent rejection; document check violations; job status/lease violations; page-number check; duplicate page-result rejection; deferred tables absent.

**Not proved:** concurrency/claiming, `FOR UPDATE SKIP LOCKED`, pool exhaustion, migration on a non-empty database, upgrade from a prior revision other than the ones here, restore, or any tenant isolation above the FK layer. No approval of the schema is implied.

### 10.5 Findings from the student's review of revisions `0001`–`0002` (2026-12-07, not fixed)

| ID | Finding | Where | Status |
|---|---|---|---|
| F-B03-01 | `memberships` can reference a custom role owned by another account; the plain FK does not bind `role_id` to the membership's `account_id`. The composite-FK pattern cannot express "same account **or** system role" | `alembic/versions/0001_core_identity.py:106-114` | Open — needs a service rule, trigger, or account-scoped system roles |
| F-B03-02 | Inconsistent role-key case rule: `uq_roles_account_id_key` is case-sensitive, `uq_roles_system_key` is case-insensitive (`lower(key)`) | `0001_core_identity.py:67,70-76` | Open — pick one rule |
| F-B03-03 | Identity constraint coverage is thin: only the email test exercises `0001`; system-role uniqueness, the action CHECK, membership status and RESTRICT deletes are untested | `tests/test_core_schema.py` | Open — add tests after `R-08`, or now if the identity models stay |
| F-B03-04 | `documents.owner_user_id` and `folders.owner_user_id` are plain FKs to the global `users` table; nothing requires the owner to be a member of the row's account. A document in account A can be owned by a user with no membership in A | `0002_documents_pages.py:40-41,94-96` | Open — service check on upload/move, or a membership-based constraint |
| F-B03-05 | Folder cycle prevention is only `parent_id <> id`; a longer cycle (`A → B → A`) is accepted by the schema and must be rejected by a recursive service check (A03 §6.2 says the same) | `0002_documents_pages.py:49` | Open — service rule required before folder move ships |
| F-B03-06 | Index gap vs A03 §8: there is no `(account_id, folder_id, updated_at)` index, so a folder listing sorted by last-modified cannot use the implemented `(account_id, updated_at)` index well. The partial unique name indexes serve name filtering/sorting, not date sorting | `0002_documents_pages.py:114-129` | Open — confirm the actual query with Kimheang before adding |
| F-B03-07 | `0002` test coverage is partial: root-name uniqueness, same-name-in-different-folders, cross-account folder FK, document checks and page-number check exist; folder self-parent, duplicate folder names, document owner cross-account, folder cycles and CASCADE-on-purge are untested | `tests/test_core_schema.py` | Open — extend after review |
| F-B03-08 | `page_results` has two independent composite FKs (to `ocr_jobs` and to `documents`), both scoped only by `account_id`. A page result can reference job J (document A) and document B in the same account; nothing ties `page_results.document_id` to `ocr_jobs.document_id` | `0003_ocr_jobs_results.py:132-143` | Open — add `(job_id, document_id) → ocr_jobs(id, document_id)` (needs a unique key on the job) or a service check |
| F-B03-09 | "Raw output is immutable" is a service promise only. There is no trigger, policy or privilege preventing `UPDATE page_results`; nothing at the DB level stops overwriting `raw_text` | `0003_ocr_jobs_results.py:110-155`; no trigger exists in any revision | Open — decide whether the immutability guarantee needs DB enforcement |
| F-B03-10 | `ocr_jobs.max_attempts` has no positivity CHECK, and `attempt_count <= max_attempts` is not enforced. A row with `max_attempts = 0` or a negative value is valid and can never be claimed normally | `0003_ocr_jobs_results.py:64` only checks `attempt_count >= 0` | Open — add `max_attempts > 0` and the attempt ceiling, or document service-only enforcement |
| F-B03-11 | `page_results.attempt_number` is not tied to an actual `ocr_job_attempts` row. A result can claim attempt 7 when only attempt 1 happened | `0003_ocr_jobs_results.py:126-131` | Open — composite FK `(job_id, attempt_number) → ocr_job_attempts(job_id, attempt_number)`, or service check |
| F-B03-12 | `0003` coverage is partial: duplicate job intent, invalid status, invalid page number and duplicate page result are tested; lease fencing on update, stale-lease recovery, `max_attempts`, job↔document result mismatch and CASCADE-on-document-delete are untested | `tests/test_core_schema.py` | Open — extend once the queue design (`D3`) is reviewed |

Added to the Kimheang handoff as questions 11–22 (`handoffs/2026-12-07-Kimheang-schema-review-request.md`). No code was changed, because `R-08` may move the identity tables to Kimheang, `D3` must decide the queue design, and the whole draft may be rewritten at review.

### 10.6 Limitations

- `R-08` unresolved: `users/models.py` may need to be replaced by Kimheang's version; if so, revision `0001` must be rewritten, not amended.
- `B-04` unresolved: every table/constraint is still a proposal.
- `max_attempts=3`, lease semantics and `outcome` values remain illustrative/unchecked.
- `documents.category` has no CHECK (D7), `page_results.confidence` is nullable (D5).
- The migration was uncommitted when it was written; it was preserved on 2026-12-08 in the local checkpoint `df6a29d` (no push, no PR).

---

## 11. Module 2 technical review — models, relationships, tenant constraints, migrations (2026-12-08)

**Scope.** Review of the committed DDL and mappings at `df6a29d`: `app/db/mixins.py`, `app/db/models.py`, `app/modules/{users,documents,ocr}/models.py`, `alembic/{env.py,versions/0001,0002,0003}`. Read from Git. **No code, test or migration was changed; no test was executed.** Design remains **Proposed**, implementation **In progress (provisional draft)**, verification **Passed for the stated 2026-12-07 tests only**.

### 11.1 What the eleven tables actually implement

| Table | PK | Tenant key | Parents (FK) | Notable constraints |
|---|---|---|---|---|
| `accounts` | `id` | — | — | `name_not_blank` |
| `users` | `id` | — (global) | — | `uq_users_oidc_subject`; unique expression index `lower(email)`; `email_shape` |
| `roles` | `id` | `account_id` nullable | `accounts` RESTRICT | `uq_roles_account_id_key` (case-sensitive); partial unique `lower(key)` for system roles |
| `role_permissions` | `(role_id, resource_type, action)` | via role | `roles` CASCADE | `action` CHECK; `resource_type_not_blank` |
| `memberships` | `(user_id, account_id)` | `account_id` | `users`, `accounts`, `roles` all RESTRICT | `status` CHECK |
| `folders` | `id` | `account_id` | `accounts`; self `(parent_id, account_id)` RESTRICT; `users` RESTRICT | `no_self_parent`; two partial unique name indexes |
| `documents` | `id` | `account_id` | `accounts`; `(folder_id, account_id)` RESTRICT; `users` RESTRICT | `size_positive`, `version_positive`, `review_state`, `source`, `storage_key_prefix`; global `uq_documents_storage_key`; two partial unique name indexes |
| `document_pages` | `(document_id, page_number)` | `account_id` (composite FK) | `documents` CASCADE | `number_positive` |
| `ocr_jobs` | `id` | `account_id` | `accounts` RESTRICT; `(document_id, account_id)` CASCADE | `status`, `attempt_range`, `lease_all_or_none`; unique `(account_id, idempotency_key)`; partial claim/lease indexes |
| `ocr_job_attempts` | `id` | `account_id` (composite FK) | `(job_id, account_id)` CASCADE | unique `(job_id, attempt_number)`; `number_positive` |
| `page_results` | `id` | `account_id` (two composite FKs) | `(job_id, account_id)` and `(document_id, account_id)` both CASCADE | unique `(job_id, page_number, attempt_number)`; `page_positive`, `attempt_positive`, `confidence_range`, `duration_non_negative` |

The recurring pattern — **denormalised `account_id` plus composite foreign keys** — is the schema's tenant mechanism (`A03 §10.3`, `B03 §5`): a child row cannot reference a parent in another account, because the FK matches the *pair*, not just the id.

### 11.2 Design rationale and business rules encoded in the DDL

1. **Text + CHECK instead of PostgreSQL ENUM** (`B03 §5`): values stay alterable without `ALTER TYPE`, and Alembic can diff them. Cost: no DB-level vocabulary object; every new value is a migration.
2. **Two partial unique indexes per name scope** (`F-A04-01`): PostgreSQL treats NULLs as distinct, so one `UNIQUE (account_id, folder_id, name)` would allow unlimited root duplicates. The `WHERE ... trashed_at IS NULL` predicate also makes trash-and-recreate legal.
3. **`RESTRICT` on account/owner/folder edges, `CASCADE` on content owned by a document/job**: deletion is deliberately *not* a single `DELETE`; it is a service saga. This encodes "never silently destroy a tenant or another user's content".
4. **`lease_all_or_none`** (`models.py:75-79`): a claim must carry owner, token and expiry together; partial leases are rejected.
5. **`storage_key LIKE account_id::text || '/%'`** (`models.py:134-137`): the object key is bound to the account at the DB level — a cheap defence against cross-account object addressing, not a substitute for R2 policy.
6. **No `relationship()` objects** (`B03 §10.2`): module boundaries stay intact and joins stay explicit in repositories, at the cost of no ORM graph navigation.
7. **`max_attempts` default 3** (`0003:35`) is illustrative (`models.py:44`, module docstring). Note it diverges from `B03 §6.7`, which said no retry constant may be hard-coded; it is *disclosed*, not hidden, and must be decided in `D04`.

### 11.3 Previously recorded findings, confirmed on re-reading

`F-B03-01` … `F-B03-12` (§10.5) are re-confirmed by reading the committed files; **no new IDs are issued for them**. In particular: `memberships.role_id` does not bind the role to the membership's account (`F-B03-01`); role-key case rules disagree (`F-B03-02`); `owner_user_id` is a global FK (`F-B03-04`); folder cycles beyond self-parent are unconstrained (`F-B03-05`); `page_results` job↔document mismatch is possible (`F-B03-08`); raw text is not immutable at the DB (`F-B03-09`); retry bounds are unchecked (`F-B03-10`); `attempt_number` is not tied to a real attempt (`F-B03-11`).

### 11.4 New findings from this review

#### DEF-B03-01 — `processing` is a legal status with no lease, and status/timestamp coherence is unconstrained

- **Class:** confirmed code reading. **Priority:** P2. **Files:** `models.py:70-79`; `0003:60-69`.
- **Impact:** `lease_all_or_none` accepts *all three columns NULL*, and `status` is checked independently, so a row may be `processing` with no lease. A recovery query of the form `WHERE status='processing' AND lease_expires_at < now()` will never match it: the job is stuck and invisible. Likewise `completed` with `finished_at IS NULL` is accepted, which breaks job-duration reporting.
- **Proposed resolution (not implemented):** add a coherence CHECK such as `(status = 'processing') = (lease_token IS NOT NULL)`, plus `finished_at` rules, once `D03`/`D04` fix the state machine.
- **Review:** Kimheang (`D01`/`D03`), student. **Test:** `T-B04-15`. **Task:** D03/D04.

#### DEF-B03-02 — `updated_at` is only maintained by ORM updates

- **Class:** confirmed code reading. **Priority:** P3 (P2 if `R-07` uses it as a version token). **Files:** `app/db/mixins.py:14-22`.
- **Impact:** `onupdate=func.now()` is emitted by SQLAlchemy on ORM `UPDATE` statements only. A worker or migration updating via Core/raw SQL does not bump the column, so `ix_documents_account_id_updated_at` ordering and any `If-Match`/ETag derived from it go stale.
- **Proposed resolution (not implemented):** either a DB trigger, or an explicit `updated_at=func.now()` in every Core update, recorded as a B05 rule.
- **Review:** student + Kimheang (`R-07`). **Test:** `T-B04-16`. **Task:** B05/G04.

#### DEF-B03-03 — `roles.is_system` and `roles.account_id` can disagree

- **Class:** confirmed code reading. **Priority:** P3. **Files:** `models.py:72-90`; `0001:56-68`.
- **Impact:** a system role may be stored with `is_system = false`, and an account role with `is_system = true`. Code that filters by either column then disagrees with code that filters by the other.
- **Proposed resolution (not implemented):** `CHECK ((account_id IS NULL) = is_system)` once system-role semantics (`F-A04-02`, `R-08`) are agreed.
- **Review:** Kimheang (`R-08`), student. **Test:** `T-B04-17`. **Task:** B03/identity review.

#### DEF-B03-04 — name uniqueness ignores surrounding whitespace

- **Class:** confirmed code reading. **Priority:** P3. **Files:** `models.py:73-85,141-154`; `0002:54-67,116-129`.
- **Impact:** `name_not_blank` only rejects an all-blank name; uniqueness is on `lower(name)`, not `lower(btrim(name))`, so `"Invoice"` and `"Invoice "` coexist. Users see two identical names and "create duplicate" succeeds.
- **Proposed resolution (not implemented):** either index `lower(btrim(name))` or normalise/validate names in the service; decide with the UI owner because display trimming is a product rule.
- **Review:** Kimheang (API/UI contract), student. **Test:** `T-B04-18`. **Task:** B03/A04 review.

#### DEF-B03-05 — `content_sha256` has no format CHECK

- **Class:** confirmed code reading. **Priority:** P3. **Files:** `models.py:99`; `0002:78`.
- **Impact:** `varchar(64)` bounds the length but accepts any 64 characters, including uppercase or non-hex, so hash-based dedupe and `ix_documents_account_id_content_sha256` lookups can silently diverge.
- **Proposed resolution (not implemented):** `CHECK (content_sha256 ~ '^[0-9a-f]{64}$')` once the hashing rule (lowercase hex, SHA-256) is confirmed with `C01`.
- **Review:** student + Kimheang (`C01`). **Test:** `T-B04-19`. **Task:** B03/C01.

#### DEF-B03-06 — nothing limits a document to one in-flight OCR job

- **Class:** confirmed code reading; **depends on an open business rule.** **Priority:** P2 *if* the rule is adopted. **Files:** `models.py:55-92`; `0003:46-83`.
- **Impact:** each job needs a distinct `idempotency_key`, so a client can enqueue N concurrent jobs for one document: duplicate GPU spend and racing writers to the same `page_results` rows (mitigated only by the unique key, which turns the race into a failure).
- **Proposed resolution (not implemented):** decide `Q-B03-01`; if one in-flight job per document is required, add a partial unique index on `(document_id) WHERE status IN ('pending','queued','processing')`.
- **Review:** Kimheang (`D01`/`D03`), student. **Test:** `T-B04-20` after the decision. **Task:** D01/D02.

#### DEF-B03-07 — a page result need not correspond to a real page row

- **Class:** confirmed code reading. **Priority:** P2. **Files:** `models.py:139-163`; `0003:126-154`.
- **Impact:** `page_results.page_number >= 1` is the only rule; nothing ties `(document_id, page_number)` to `document_pages`. A result for page 99 of a three-page document is valid, so a UI page list built from results shows phantom pages, and `E02`'s aggregation has no anchor.
- **Proposed resolution (not implemented):** composite FK `(document_id, page_number) → document_pages(document_id, page_number)` — but that forces the worker to create page rows before results, which is a real ordering decision for `D05`; alternatively a service check.
- **Review:** Kimheang (`D05`), student. **Test:** `T-B04-21`. **Task:** D05/E02.

#### DEF-B03-08 — several foreign-key columns have no supporting index

- **Class:** confirmed code reading (DDL inventory). **Priority:** P3. **Files:** `0001:97-118`; `0002:25-148`; `0003:26-154`.
- **Impact:** PostgreSQL does not index FK columns automatically. Uncovered: `memberships.account_id`, `memberships.role_id`, `folders.owner_user_id`, `documents.owner_user_id`, `document_pages.account_id`, `ocr_job_attempts.account_id`, `page_results.account_id`, `page_results.document_id`. `RESTRICT`/`CASCADE` checks and owner-scoped listings will seq-scan these. Harmless at MVP size, visible under `H01` volume, and it also means the composite tenant FK on `(document_id, account_id)` is indexed only by its leading column in some cases.
- **Proposed resolution (not implemented):** add indexes against the actual queries, not blindly — coordinate with `A03 §8`/`F04`.
- **Review:** student + Kimheang (query shapes). **Test:** `T-B04-22` (catalog assertion of expected indexes). **Task:** F04/G02.

#### DEF-B03-09 — `idempotency_key` may be blank and unbounded

- **Class:** confirmed code reading. **Priority:** P3. **Files:** `models.py:42`; `0003:33`.
- **Impact:** `''` is accepted; because of `uq_ocr_jobs_account_id_idempotency_key`, the first blank-key job blocks every later blank-key job in that account, producing a confusing 409 instead of a validation error. An arbitrarily long key bloats the unique index.
- **Proposed resolution (not implemented):** `CHECK (length(btrim(idempotency_key)) > 0)` plus a length bound agreed with Kimheang (`A02` Q7, header contract).
- **Review:** Kimheang (`B-05`). **Test:** `T-B04-23`. **Task:** B05.

#### DEF-B03-10 — the status vocabularies exist twice (Python and SQL) and are unlinked

- **Class:** confirmed code reading. **Priority:** P3. **Files:** `users/models.py:33-34`; `documents/models.py:31-32`; `ocr/models.py:32`; all three revisions.
- **Impact:** `JOB_STATUSES`, `DOCUMENT_SOURCES`, `REVIEW_STATES`, `PERMISSION_ACTIONS`, `MEMBERSHIP_STATUSES` are defined but **never referenced** — the CHECK constraints use literal strings. Changing a value means editing both, and nothing detects the drift (see `DEF-B04-04`).
- **Proposed resolution (not implemented):** build the CHECK text from the tuples, or add a static test asserting the literals match the constants.
- **Review:** student. **Test:** `T-B04-24` (static, no DB). **Task:** B03/B04.

#### DEF-B03-11 — `documents.page_count` is unconstrained and never reconciled

- **Class:** confirmed code reading. **Priority:** P3. **Files:** `models.py:103`; `0002:82`.
- **Impact:** `0`, negative or a stale count are all valid; nothing compares it with `COUNT(document_pages)`. Progress indicators and pagination that trust `page_count` are wrong after a partial OCR or a re-upload.
- **Proposed resolution (not implemented):** decide whether the count is authoritative (update it in the same transaction as page rows) or derived (drop it); if kept, add `CHECK (page_count IS NULL OR page_count >= 0)`.
- **Review:** Kimheang (`C01`/`D01`), student. **Test:** `T-B04-25`. **Task:** C01/D05.

### 11.5 Tenant isolation — what is enforced where

| Edge / rule | Enforced by | Status |
|---|---|---|
| Child row must belong to the same account as its parent (documents↔folders, pages↔documents, jobs↔documents, attempts↔jobs, results↔jobs/documents) | Composite FKs in `0002`/`0003` | **DB-enforced, partially tested** (folder and job edges tested; parent-folder and page edges not) |
| Object key belongs to the account | `storage_key_prefix` CHECK | DB-enforced, tested |
| Document owner is a member of the account | nothing | **Not enforced** (`F-B03-04`) |
| Membership role belongs to the membership's account | nothing | **Not enforced** (`F-B03-01`) |
| Query-level row filtering per request | repository/service (`B05`, not built) | **Not implemented** |
| Route authentication / role checks | Kimheang's layer (not built) | **Not implemented** |

No row-level-security policy is proposed; that would be a new architecture decision, not an assumption to make.

### 11.6 Transaction and delete-order behaviour implied by the DDL

1. `documents` deletion cascades to `document_pages`, `ocr_jobs`, `page_results` and (via jobs) `ocr_job_attempts`; the ORM does not do this — PostgreSQL does, so it happens even for Core/SQL callers.
2. `folders` deletion is `RESTRICT`ed while documents or child folders exist; a folder purge must move or delete children first, in one unit of work.
3. `accounts` deletion is `RESTRICT`ed by every tenant table; deleting a tenant is a multi-step purge, not a statement.
4. Deleting a document therefore destroys its OCR history. Whether that is acceptable is `Q-B03-03` (retention/audit, `G04`), not a decision to take here.
5. Migrations are reversible only for empty/test databases (`B03 §4.1`): `downgrade base` drops tables and their data.

### 11.7 Security implications

- Positive: no credentials in `alembic.ini`; the URL comes from settings or the caller; object keys are account-bound; tenant edges use composite FKs; `RESTRICT` prevents accidental tenant wipe.
- Negative: the DB will accept any `account_id` supplied by a trusted process — isolation above the FK layer is a service/repository responsibility that **does not exist yet**. A repository bug is a cross-tenant data leak, not a constraint violation.
- Unchanged: raw OCR text is mutable by any process with table privileges (`F-B03-09`); there is no audit table or append-only trail.

### 11.8 Required reviews

| Reviewer | What must be reviewed | Blocking |
|---|---|---|
| Kimheang | `R-08` identity authorship; `D01`/`D03` job states and queue; `D05` result shape; idempotency header (`A02` Q7); query shapes for indexes | Yes, before merge |
| Sokry | SDD/data-dictionary consistency once the schema is reviewed | No |
| Supervisor | Academic authorization for AI-assisted implementation (`B-09`) | Yes, before claiming completion |
| Student | Line-by-line ability to explain every table/constraint (not yet demonstrated) | Yes, academic readiness |

### 11.9 Planned regression tests (B04 owns execution; all **not written, not run**)

`T-B04-15` processing-without-lease rejected · `T-B04-16` `updated_at` behaviour on ORM vs raw update · `T-B04-17` `is_system`/`account_id` coherence · `T-B04-18` whitespace-insensitive name uniqueness · `T-B04-19` hash format rejected · `T-B04-20` second in-flight job rejected (after `Q-B03-01`) · `T-B04-21` result without page row rejected · `T-B04-22` expected FK indexes exist · `T-B04-23` blank idempotency key rejected · `T-B04-24` Python/SQL vocabulary equality (static) · `T-B04-25` `page_count` rule.

### 11.10 Open questions (not defects, not decided here)

| ID | Question | Owner |
|---|---|---|
| Q-B03-01 | Is one in-flight OCR job per document a required rule? | Kimheang (`D01`/`D03`) |
| Q-B03-02 | Are `users` global (unique email and `oidc_subject`) across accounts, and is a single-issuer assumption acceptable with no `issuer` column? | Kimheang (`D4`/`R-08`) |
| Q-B03-03 | Must OCR results/attempts survive document deletion (audit/retention), or is `CASCADE` correct? | Team + supervisor (`G04`/`D9`) |
| Q-B03-04 | Is one role per membership (`PK(user_id, account_id)`) intended, or do users need multiple roles? | Kimheang (RBAC design) |
| Q-B03-05 | Is `role_permissions.resource_type` a free vocabulary or an enumerated one? | Kimheang (`D1`/`Q14`) |
| Q-B03-06 | Is account deletion a purge saga by design (every tenant edge is `RESTRICT`)? | Team (`G04`/`D9`) |

### 11.11 Learning notes and defense questions (for later study — **not yet answered**)

Learning points to be able to explain unaided: why composite FKs beat a single-column FK plus a trigger; why NULLs defeat a plain unique index and how partial indexes fix it; why `CHECK` cannot replace a service rule across tables; why `RESTRICT` is a business decision, not a default; why Alembic cannot diff `CHECK` constraints.

Questions for defense preparation:

1. Trace the two paths by which a `documents` row is deleted, and list every table row that disappears with it.
2. Why is `document_pages.account_id` present when `document_id` already implies the account? What exactly does it buy?
3. A user with no membership in account A uploads into A. Which constraint stops it today? (Answer: none — `F-B03-04`.)
4. Why can two documents named "Contract" exist at the account root and also in one folder, but not two in the same folder?
5. What does `lease_all_or_none` actually guarantee, and what does it *not* guarantee?
6. Explain the difference between a partial unique index `WHERE ... trashed_at IS NULL` and a soft-delete flag without one.
7. Which revision would be rewritten, not amended, if `R-08` moves identity models to Kimheang, and why?
8. Where would you add a constraint to prevent a page result claiming an attempt that never ran, and what would break first?

