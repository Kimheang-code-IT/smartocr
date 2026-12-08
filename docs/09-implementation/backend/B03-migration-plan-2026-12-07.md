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
| Reviewers | **Required before execution:** Kimheang (schema/identity), Sokry (SDD consistency) |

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
- The migration was never committed or pushed; it exists only as untracked files on the local branch.
