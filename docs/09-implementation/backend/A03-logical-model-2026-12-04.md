# A03 — Candidate 3NF Logical Model and Data Dictionary Draft

## 1. Identification

| Field | Value |
|---|---|
| Record ID | A03 |
| Title | Candidate logical data model (entities, keys, constraints, dictionary draft) |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-04 |
| Issue / requirement | #50 database, #52 documents, #53 OCR, #54 extraction, #55 reporting — issue text **UNVERIFIED** (private repo, anonymous API returns 404). Scope from `docs/BACKEND_WORKSTREAMS.md:18-27` |
| Phase / week | P3 (Weeks 6–8), design |
| Status (design) | **Proposed** — a candidate model for review, not an approved schema |
| Status (implementation) | **Not started** — no SQLAlchemy model, migration or SQL |
| Status (verification) | **Not run** — a logical model cannot be tested; no database exists |
| Branch / commit / PR | None (`B-02`). Tree `main@c8487f5` + untracked `docs/09-implementation/` |
| Reviewer | **Pending:** Kimheang (API/security, tenant isolation), Sokry (SDD consistency) |
| Inputs | A01 §7, A02 §4–§10, `DATABASE_DESIGN.md`, `SYSTEM_ARCHITECTURE.md`, `TEAM_ROLES.md`, `API_SECURITY.md`, `frontend/lib/types.ts` |

**Scope:** logical entities, attributes, keys, relationships, candidate constraints/indexes, normalization rationale, and a data dictionary draft for the persistence owned by this workstream.
**Non-scope:** physical types as final decisions, DDL, Alembic revisions, ORM classes, seed data, performance measurement, and resolving D1–D9.

> **Design status warning.** `DATABASE_DESIGN.md:7-23` calls its 12 entities "design candidates, not confirmed database tables". This record is the same class of artifact. It is deliberately **not** aligned table-for-table with the login-protected 17-table Eraser ERD (`B-03`); §13 lists every difference so reconciliation can happen once, in review, instead of twice.

---

## 2. Problem and objective

A01 found the candidate schema cannot represent what the delivered frontend already renders: no folders (`M-01`), no permission matrix (`M-03`), no trash semantics (`M-04`), no content hash (`M-05`), no language tags (`M-06`), and no correction history shape the UI can consume (`M-09`). A02 then added interface requirements the original 12 entities cannot express: optimistic concurrency, a review flag distinct from job state, worker leases, idempotency keys and object-deletion obligations.

**Objective:** produce one coherent candidate model in 3NF that covers FR-01/02/03/05/07/10/11/12 and records, per gap, either a resolution or a documented deferral.

**Acceptance criteria**

| ID | Criterion |
|---|---|
| AC-01 | Every baseline entity has purpose, PK, FKs, owning module |
| AC-02 | M-01…M-16 each resolved or explicitly deferred with a reason |
| AC-03 | 3NF rationale recorded, including every deliberate denormalization |
| AC-04 | Data dictionary draft covers all baseline attributes |
| AC-05 | No D1–D9 silently resolved; D5/D7-dependent columns marked provisional |
| AC-06 | No SQL, ORM, migration or seed artifact produced |
| AC-07 | Constraints and indexes tied to a stated query or rule |
| AC-08 | Every difference from `DATABASE_DESIGN.md`/Eraser ERD listed for reconciliation |

---

## 3. Method

1. Took A01 §7.1–§7.3 as the gap list and A02 §9–§10 as the interface requirements; did not re-audit the frontend.
2. Modelled each entity from its requirement (FR-0x) and its consumer (frontend operation or worker step), not from the candidate table names.
3. Applied 1NF (no repeating groups/arrays for scoped values), 2NF (no partial dependency on composite keys), 3NF (no transitive dependency), then recorded the two intentional exceptions in §10.3.
4. Checked the model against the five mandatory quality gates in `DATABASE_DESIGN.md:60`: tenant-safe FKs, explicit nullability, job idempotency, quota transaction semantics, delete/retention behaviour.
5. Cross-checked every constraint against a real operation in `frontend/lib/api/contracts.ts` or a worker step in `OCR_PIPELINE.md`.

Sources re-read for this record: `docs/02-architecture/{DATABASE_DESIGN,SYSTEM_ARCHITECTURE,OCR_PIPELINE}.md`, `docs/04-security/API_SECURITY.md`, `docs/01-project/TEAM_ROLES.md`, `docs/03-development/MODULE_SPECIFICATIONS.md`, `backend/README.md`, `frontend/lib/types.ts`, `frontend/lib/api/contracts.ts`. State re-verified 2026-12-04: HEAD `c8487f5`, no schema/code added, `origin/develop...main` = `0  5`.

---

## 4. Modelling conventions (proposed)

| Convention | Proposal | Why |
|---|---|---|
| Identifier | `UUID` PK, generated server-side | avoids client-chosen ids; M-11 adapter mapping remains open |
| Time | `TIMESTAMPTZ` in UTC, `created_at`/`updated_at` on mutable rows | `DATABASE_DESIGN.md:58` |
| Money/size | `BIGINT` bytes, `NUMERIC(18,4)` for money **only if** F01 requires it | avoid float |
| Enumerations | `TEXT` + `CHECK` (or a lookup table for user-editable sets) | PostgreSQL native `ENUM` is painful to evolve in migrations |
| Soft delete | `trashed_at TIMESTAMPTZ NULL`; purge is a separate obligation | M-04, C06 |
| Tenant key | `account_id` on every tenant-owned row | defense in depth, `API_SECURITY.md:13` |
| Naming | `snake_case`, singular table names, `<entity>_id` FKs | `CODING_STANDARDS` style, no existing schema to contradict |
| Secrets | only `verifier_hash` + `prefix` stored; never the key | `API_SECURITY.md:15-16` |
| PII | audit `details` is `JSONB` with an allowlist, no raw document text | `API_SECURITY.md:19` |

---

## 5. Entity catalogue (baseline, 22)

| # | Entity | Purpose | Owning module |
|---|---|---|---|
| 1 | `accounts` | tenant boundary | users/auth (Kimheang) |
| 2 | `users` | app identity mapped to OIDC subject | users/auth |
| 3 | `roles` | named role per account (or system role) | users/auth |
| 4 | `role_permissions` | role × resource type × action | users/auth |
| 5 | `memberships` | user ↔ account with a role | users/auth |
| 6 | `folders` | document tree | documents (Vongvechika) |
| 7 | `documents` | file metadata, review state, storage pointer | documents |
| 8 | `document_pages` | page order and geometry | documents |
| 9 | `document_languages` | per-document language tags (provisional, D5) | documents |
| 10 | `ocr_jobs` | queue lifecycle, lease, retry | ocr |
| 11 | `ocr_job_attempts` | one row per claim attempt | ocr |
| 12 | `page_results` | immutable raw + normalized per-page text | ocr |
| 13 | `extracted_fields` | raw structured field extraction | extraction |
| 14 | `corrections` | append-only human edits | documents/review |
| 15 | `api_keys` | key metadata and verifier | developer_api (Kimheang) |
| 16 | `api_key_scopes` | scopes per key (1NF) | developer_api |
| 17 | `api_usage` | append-only request history | developer_api |
| 18 | `quota_policies` | allowed volume per account/period | developer_api |
| 19 | `usage_counters` | atomic consumed counter per period | developer_api |
| 20 | `audit_events` | security-relevant actions | admin (Kimheang) |
| 21 | `object_deletions` | durable R2 delete obligation | documents/storage |
| 22 | `idempotency_keys` | replay-safe submission records | shared |

**Not in the baseline** (reasons in §12): `document_types`, `document_classifications` (D7 unresolved), `chat_threads`/`chat_messages` (FR-06 stretch), `export_jobs` (FR-08 owned by reports/Kimheang), `sessions`/`refresh_tokens` (D4 unresolved).

**Entity count difference vs the Eraser ERD:** the ERD is described as 17 tables including 5 proposals; this baseline is 22 because it adds folders, role permissions, key scopes, usage counters, delete obligations, idempotency keys and language tags, and excludes 4 unresolved/deferred ones. No claim is made that either list is approved.

---

## 6. Key entities — attributes

### 6.1 `documents`

| Attribute | Candidate type | Null | Rule / source |
|---|---|---|---|
| `id` | UUID | no | PK |
| `account_id` | UUID | no | FK → accounts; tenant key |
| `owner_user_id` | UUID | no | FK → users; uploader, not necessarily folder owner |
| `folder_id` | UUID | yes | FK → folders; NULL = account root |
| `name` | TEXT | no | `CHECK (length(btrim(name)) > 0)`; unique per parent among non-trashed rows |
| `mime_type` | TEXT | no | stored as sniffed value, not client claim (`M-13`) |
| `size_bytes` | BIGINT | no | `CHECK (size_bytes > 0)`; limit not yet approved |
| `content_sha256` | CHAR(64) | no | dedupe/efficiency (`M-05`, D8); uniqueness policy open |
| `source` | TEXT | no | `CHECK IN ('upload','demo','api')` (`types.ts:20`) |
| `category` | TEXT | yes | D7-dependent; no CHECK until approved |
| `review_state` | TEXT | no | `CHECK IN ('not_required','pending','accepted')`, default `not_required` |
| `page_count` | INT | yes | derived at processing time; NULL before parsing |
| `version` | INT | no | optimistic concurrency, default 1 (`F-A02-03`) |
| `storage_key` | TEXT | no | unique; opaque, account-prefixed (`A02 §8`) |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | UTC |
| `trashed_at` | TIMESTAMPTZ | yes | soft delete (`M-04`) |

Deliberately **absent**: `ocr_status`. Status is derived from the latest `ocr_jobs` row plus `review_state` (`A02 §9`, `M-07`/`M-08`).

### 6.2 `folders`

| Attribute | Type | Null | Rule |
|---|---|---|---|
| `id` | UUID | no | PK |
| `account_id` | UUID | no | FK → accounts |
| `parent_id` | UUID | yes | FK → folders; NULL = account root |
| `name` | TEXT | no | non-empty; unique per `(account_id, parent_id)` among non-trashed |
| `owner_user_id` | UUID | no | FK → users |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | |
| `trashed_at` | TIMESTAMPTZ | yes | restoring a child of a trashed parent is defined in §9 |

Cycle prevention cannot be a plain FK: it needs a recursive check in the service plus rejection when `parent_id = id` (`CHECK (parent_id IS NULL OR parent_id <> id)`). Depth cap remains an open value.

### 6.3 `ocr_jobs`

| Attribute | Type | Null | Rule |
|---|---|---|---|
| `id` | UUID | no | PK |
| `account_id` | UUID | no | FK → accounts |
| `document_id` | UUID | no | FK → documents |
| `status` | TEXT | no | `CHECK IN ('pending','queued','processing','completed','failed')` |
| `idempotency_key` | TEXT | no | unique with `account_id` |
| `attempt_count` | SMALLINT | no | default 0, `CHECK (attempt_count >= 0)` |
| `max_attempts` | SMALLINT | no | proposed default 3, unapproved value |
| `lease_owner` | TEXT | yes | worker id |
| `lease_token` | UUID | yes | fencing token, rotated per claim (`A02 §7`) |
| `lease_expires_at` | TIMESTAMPTZ | yes | stale-claim recovery |
| `next_retry_at` | TIMESTAMPTZ | yes | backoff (`D04`) |
| `last_error_code` | TEXT | yes | sanitized; no stack traces |
| `queued_at` / `started_at` / `finished_at` | TIMESTAMPTZ | yes | lifecycle timestamps |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | |

`documents` has no `current_job_id`; the latest job is resolved by `(document_id, created_at DESC)` and indexed accordingly (§8).

### 6.4 `page_results`

| Attribute | Type | Null | Rule |
|---|---|---|---|
| `id` | UUID | no | PK |
| `job_id` | UUID | no | FK → ocr_jobs |
| `document_id` | UUID | no | FK → documents (composite-consistent, §10.3) |
| `page_number` | INT | no | `CHECK (page_number >= 1)` |
| `attempt_number` | SMALLINT | no | which attempt produced this row |
| `raw_text` | TEXT | no | **immutable** model output (`E01`) |
| `normalized_text` | TEXT | yes | derived; replaces nothing |
| `confidence` | NUMERIC(5,4) | yes | only if the model supplies it (D5) |
| `model_revision` | TEXT | yes | pinned inference version (`OCR_PIPELINE.md:25`) |
| `unicode_policy` | TEXT | yes | normalization policy used |
| `duration_ms` | INT | yes | per-page timing |
| `created_at` | TIMESTAMPTZ | no | |

Unique `(job_id, page_number, attempt_number)`. A re-run creates a **new job**, not a new attempt on the old one, so "current result" is unambiguous.

### 6.5 `corrections`

| Attribute | Type | Null | Rule |
|---|---|---|---|
| `id` | UUID | no | PK |
| `document_id` | UUID | no | FK → documents |
| `extracted_field_id` | UUID | yes | FK → extracted_fields; NULL when correcting free text |
| `page_number` | INT | yes | for text corrections |
| `field_label` | TEXT | yes | when no extracted row exists |
| `previous_value` | TEXT | yes | NULL on first edit |
| `new_value` | TEXT | yes | NULL = cleared value |
| `reason` | TEXT | yes | optional user note |
| `actor_user_id` | UUID | no | FK → users |
| `created_at` | TIMESTAMPTZ | no | append-only; no `updated_at` |

Append-only by design: `M-09`/`E03` require history and actor/time. The materialized "current corrected value" is computed from the latest row per `(document_id, field_label)`; if that proves too slow, a cache column may be added later **with** a documented invariant.

### 6.6 `memberships`

| Attribute | Type | Null | Rule |
|---|---|---|---|
| `user_id` | UUID | no | FK → users |
| `account_id` | UUID | no | FK → accounts |
| `role_id` | UUID | no | FK → roles |
| `status` | TEXT | no | proposed `active|invited|disabled` |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | |

PK `(user_id, account_id)`; unique membership per account/user (`DATABASE_DESIGN.md:58`). This separates the two concepts A01 found conflated (`memberships / roles`).

---

## 7. Remaining entities — essential attributes

| Entity | Key attributes | Key constraints |
|---|---|---|
| `accounts` | `id`, `name`, `slug`?, `created_at` | unique `slug` if used |
| `users` | `id`, `oidc_subject`, `email`, `display_name`, `position`?, `disabled`, `last_login_at`, `created_at` | unique `oidc_subject`; unique `email` (case-insensitive index) |
| `roles` | `id`, `account_id`?, `key`, `name`, `description`, `is_system` | unique `(account_id, key)`; system roles have `account_id NULL` |
| `role_permissions` | `role_id`, `resource_type`, `action` | PK `(role_id, resource_type, action)`; action set from `types.ts:44-51` |
| `document_pages` | `document_id`, `page_number`, `width_px`, `height_px`, `dpi`? | PK `(document_id, page_number)` |
| `document_languages` | `document_id`, `language_code` | PK `(document_id, language_code)`; provisional (D5) |
| `ocr_job_attempts` | `id`, `job_id`, `attempt_number`, `worker_id`, `lease_token`, `started_at`, `finished_at`, `outcome`, `error_code` | unique `(job_id, attempt_number)` |
| `extracted_fields` | `id`, `document_id`, `page_number`?, `field_label`, `raw_value`, `value_kind`, `confidence`?, `source_result_id`?, `created_at` | raw only — **no** corrected value column |
| `api_keys` | `id`, `account_id`, `created_by_user_id`, `label`, `prefix`, `verifier_hash`, `status`, `created_at`, `last_used_at`, `expires_at`, `revoked_at` | unique `prefix`; unique `verifier_hash` |
| `api_key_scopes` | `api_key_id`, `scope` | PK `(api_key_id, scope)` |
| `api_usage` | `id`, `account_id`, `api_key_id`?, `endpoint`, `method`, `response_status`, `latency_ms`, `request_id`, `occurred_at` | append-only; index `(account_id, occurred_at)` |
| `quota_policies` | `account_id`, `period`, `request_limit`, `effective_from`, `effective_to`? | unique `(account_id, period, effective_from)` |
| `usage_counters` | `account_id`, `period_start`, `used` | PK `(account_id, period_start)`; atomic `UPDATE … RETURNING` or upsert |
| `audit_events` | `id`, `account_id`, `actor_user_id`?, `actor_type`, `action`, `resource_type`, `resource_id`?, `severity`, `details`, `request_id`, `occurred_at` | `severity IN ('info','warning','critical')` (`types.ts:69`) |
| `object_deletions` | `id`, `account_id`, `storage_key`, `reason`, `attempts`, `last_error`, `created_at`, `completed_at` | unique `storage_key` while pending; index on `completed_at` |
| `idempotency_keys` | `account_id`, `scope`, `key`, `request_hash`, `response_ref`, `created_at`, `expires_at` | PK `(account_id, scope, key)` |

---

## 8. Indexes (candidate) and query intent

| Index | Table | Serves |
|---|---|---|
| `(account_id, folder_id, name)` partial `WHERE trashed_at IS NULL` | documents | file browser list + name sort |
| `(account_id, folder_id, updated_at)` partial | documents | last-modified sort |
| `(account_id, trashed_at)` | documents, folders | trash/archive views |
| `(account_id, content_sha256)` | documents | dedupe lookup (D8; unique only if approved) |
| `(account_id, parent_id)` | folders | tree expansion |
| `(document_id, created_at DESC)` | ocr_jobs | latest job per document (status derivation) |
| `(status, next_retry_at)` partial `WHERE status = 'queued'` | ocr_jobs | claim scan; **D3-dependent** |
| `(lease_expires_at)` partial `WHERE status = 'processing'` | ocr_jobs | stale-claim recovery |
| `(job_id, page_number)` | page_results | result assembly in page order |
| `(document_id, field_label)` | extracted_fields | field rendering |
| `(document_id, created_at)` | corrections | history display |
| `(account_id, occurred_at DESC)` | api_usage | developer usage charts |
| `(account_id, occurred_at DESC)` | audit_events | audit screen |
| `(account_id, status)` | api_keys | key listing |

F04 (search) is intentionally absent: FTS vs `pg_trgm` is D6 and must not be pre-decided by an index choice.

---

## 9. Trash, restore and delete semantics (proposed)

1. `trash_items` sets `trashed_at = now()` on the item and, for a folder, on all descendants (recursive CTE or materialized path — method is an implementation choice, not a schema one).
2. `restore_items` clears `trashed_at`. Restoring a child whose parent is still trashed places it at the account root **or** fails; this is a product decision, recorded as open (A02 Q17 area).
3. `purge_items` deletes DB rows inside one transaction and inserts one `object_deletions` row per storage key **in the same transaction**. The worker then deletes objects and marks `completed_at`. No remote call occurs inside the DB transaction.
4. Retention period is **not defined** anywhere in the repository; `A02 Q17` proposes 30 days as an example only. No default is asserted here.

---

## 10. Normalization

### 10.1 Applied

- **1NF:** scopes, permissions, languages and folder membership are rows, not arrays. `role_permissions.actions` from the frontend (`types.ts:57`) becomes one row per action.
- **2NF:** `document_pages`, `document_languages`, `api_key_scopes`, `role_permissions` use composite PKs where every non-key attribute depends on the whole key.
- **3NF:** `accounts` is referenced by FK rather than duplicating account name/plan on child rows; `role_id` is referenced rather than copying role text onto `memberships`.
- **Derived data:** `documents.ocr_status` removed (derived); `documents.page_count` retained because it is written once during processing and read on every list — recorded as derived-but-materialized.

### 10.2 Deliberately not normalized

- `audit_events.details` is `JSONB`: audit payloads vary by action and are never joined. The trade-off is weaker validation, mitigated by an allowlist and no free-text PII.
- `extracted_fields.raw_value` is text with `value_kind`, pending the F01 field contract; typed columns per document type would multiply tables before the contract exists.

### 10.3 Controlled denormalization — tenant key

`account_id` appears on `documents`, `folders`, `ocr_jobs`, `page_results`, `api_keys`, `api_usage`, `audit_events` and `object_deletions` even though it is reachable through a parent. This is intentional: every query filters by tenant, and `API_SECURITY.md:13` requires isolation at the data layer, not only at the route.

**Required safeguard:** parents expose a unique `(id, account_id)` and children use **composite FKs**, e.g.

- `ocr_jobs (document_id, account_id) → documents (id, account_id)`
- `page_results (job_id, account_id) → ocr_jobs (id, account_id)`
- `folders (parent_id, account_id) → folders (id, account_id)`

Without composite FKs, a job row could reference a document owned by a different account and only the application would notice. This is the schema-level half of A01 §5 item 1; the service-level half is A02 §4.

---

## 11. Gap resolution (M-01…M-16)

| ID | Gap | Resolution in this model | Status |
|---|---|---|---|
| M-01 | no folders | `folders` + `documents.folder_id` + tree indexes | Resolved (proposal) |
| M-02 | no assistant persistence | `chat_threads`/`chat_messages` deferred; FR-06 is stretch | Deferred |
| M-03 | no permission matrix | `roles` + `role_permissions` (role × resource × action) | Resolved |
| M-04 | undefined trash semantics | `trashed_at` + §9 + purge obligation | Resolved (retention value open) |
| M-05 | no content hash | `documents.content_sha256` | Resolved (uniqueness open) |
| M-06 | no language tags | `document_languages` | Provisional — D5 |
| M-07 | 6 vs 5 job states | internal 5-state `ocr_jobs.status`; `review_state` separate | Proposed mapping (A02 §9) |
| M-08 | two status sources | `documents.ocr_status` dropped; derive from jobs | Resolved |
| M-09 | corrections last-write-wins | append-only `corrections` | Resolved |
| M-10 | extracted fields shape | `extracted_fields` rows with `value_kind`; typed contract open | Partially — F01 |
| M-11 | readable ids vs UUID | UUID PKs; adapter maps demo ids | Not decided |
| M-12 | role vocabulary | `roles.key` is free text; mapping open (Q14) | Not decided |
| M-13 | upload limits | none asserted; `CHECK` only on positivity | Blocked (limits unapproved) |
| M-14 | hard-coded categories | `category` nullable, no CHECK | Deferred (D7) |
| M-15 | report indexes | job/document/usage indexes in §8 | Resolved |
| M-16 | audit severity/doctype | `severity`, `resource_type` | Resolved |

---

## 12. Deferred and out-of-baseline entities

| Entity | Why excluded | Unblocks when |
|---|---|---|
| `document_types`, `document_classifications` | D7 unresolved; adding tables would imply classification is in scope | D7 decided |
| `chat_threads`, `chat_messages` | FR-06 is explicitly optional/stretch | core path verified |
| `export_jobs` | FR-08 endpoints/export owned by reports module (Kimheang) | F06 contract agreed |
| `sessions`, `refresh_tokens` | D4 (OIDC provider) unresolved; session mechanism is Kimheang's | D4 decided |
| `document_versions` (file version history) | frontend has no version UI; FR-07 does not require it | scope review |

---

## 13. Differences from the existing candidate design

| Difference | `DATABASE_DESIGN.md` / Eraser ERD | This model | Why |
|---|---|---|---|
| Folders | absent | `folders` | M-01, FR-07 |
| Membership vs role | one row "memberships / roles" | two tables + `role_permissions` | M-03, M-12 |
| Results | `ocr_results` (job/page) | `page_results` with attempt + immutability | E01, E02, D5 |
| Corrections | `corrections` unspecified | append-only, no update | M-09, E03 |
| Key scopes | not stated | `api_key_scopes` | 1NF, API_SECURITY |
| Quota | `quota_policies` proposal only | policy + `usage_counters` | atomic counting, API_SECURITY:22 |
| Delete | implied | `object_deletions` | C06, two-system consistency |
| Idempotency | not stated | `idempotency_keys` | A02 Q7 |
| Trash | implied soft delete | `trashed_at` + §9 | M-04 |
| Status | `documents.status` + `ocr_jobs.status` | jobs only + `review_state` | M-07/M-08 |

These differences are **proposals for reconciliation**. The Eraser ERD has not been read (`B-03`), so no claim is made about what it contains beyond the summary in `DATABASE_DESIGN.md:46-58`.

---

## 14. Findings requiring review (not blockers)

| ID | Finding | Reviewer |
|---|---|---|
| F-A03-01 | **Schema ownership vs module ownership.** `backend/README.md:26-36` gives the `users` module to Kimheang, but PostgreSQL/Alembic ownership is Vongvechika's. Who authors `accounts`/`users`/`roles`/`memberships` models and migrations is unstated | Kimheang (`R-08`) |
| F-A03-02 | The candidate ERD cannot represent the delivered folder tree or permission matrix; the baseline needs 22 entities, not 17 | Kimheang + Sokry |
| F-A03-03 | `documents.category` cannot be `NOT NULL` and `document_languages` cannot be justified until D7/D5 are decided | team |
| F-A03-04 | Without composite `(id, account_id)` FKs, child rows can cross account boundaries; this is enforceable in the schema, not only in code | Kimheang |
| F-A03-05 | Quota cannot be enforced by counting `api_usage` rows under concurrency; a counter row with atomic upsert is required | Kimheang |

---

## 15. Acceptance result

| ID | Criterion | Result |
|---|---|---|
| AC-01 | Entity purpose/PK/FK/owner recorded | Met — §5, §6, §7 |
| AC-02 | M-01…M-16 each resolved or deferred | Met — §11 |
| AC-03 | 3NF rationale + denormalizations | Met — §10 |
| AC-04 | Dictionary draft covers baseline | Met — §6/§7 (compact for non-core) |
| AC-05 | D1–D9 untouched | Met — D5/D7 marked provisional; §12 |
| AC-06 | No SQL/ORM/migration | Met |
| AC-07 | Constraints/indexes tied to intent | Met — §8, §9 |
| AC-08 | Differences listed | Met — §13 |

**Status:** Design **Proposed** · Implementation **Not started** · Verification **Not run** · Review **Pending**.

---

## 16. Next steps

| Step | Depends on | Can start now? |
|---|---|---|
| Send §13 + F-A03-01…05 to Kimheang for review | Kimheang | Yes |
| A04 — per-table constraint/default/cascade checklist | A03 review | Partially (draft) |
| Reconcile with the live Eraser ERD | `B-03` | No |
| B03 — baseline migration | `B-04` (approved schema), `B-09`, `B-02` | No |
| Confirm field types (`value_kind`, money/date) | F01 contract | No |

No branch, commit or teammate file was touched.
