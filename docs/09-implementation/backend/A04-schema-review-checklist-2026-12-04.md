# A04 — Per-Table Constraint, Default and Cascade Checklist

## 1. Identification

| Field | Value |
|---|---|
| Record ID | A04 |
| Title | Schema review checklist: PK/FK, nullability, defaults, unique/check constraints, index intent, delete semantics |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-04 |
| Issue / requirement | #50 database (primary), #52/#53/#54/#55 (consumers) — issue text **UNVERIFIED** |
| Phase / week | P3, design |
| Status (design) | **Proposed** — checklist for review, not an approved schema |
| Status (implementation) | **Not started** — no DDL, ORM or migration |
| Status (verification) | **Not run** — constraints cannot be tested without a database (`B-08`) |
| Branch / commit / PR | None (`B-02`); tree `main@c8487f5` |
| Reviewer | **Pending:** Kimheang (tenant/security constraints), Sokry (SDD traceability) |
| Depends on | `backend/A03-logical-model-2026-12-04.md` |

**Scope:** one reviewable row per baseline table plus a cross-table invariant list and a reviewer checklist.
**Non-scope:** choosing numeric business limits, writing SQL, choosing index types (B-tree assumed unless stated), or resolving D1–D9.

---

## 2. Global rules proposed for every table

| Rule | Proposal | Rationale |
|---|---|---|
| Primary key | `UUID`, server-generated, never updated | `A03 §4`; demo string ids map in the adapter (M-11 open) |
| Tenant column | `account_id NOT NULL` on every tenant-owned table | `API_SECURITY.md:13` |
| Composite tenant FK | children reference parents by `(id, account_id)`, not `id` alone | stops cross-account linkage at the schema level (`A03 §10.3`) |
| Delete action | `ON DELETE RESTRICT` by default; `CASCADE` only for rows **owned** by the parent and only inside one transaction | prevents silent data loss |
| Update action | never `ON UPDATE CASCADE` | PKs are immutable |
| Timestamps | `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`; `updated_at` set by the application on write | one writer, no trigger-vs-ORM drift; `DATABASE_DESIGN.md:58` |
| Boolean flags | `NOT NULL DEFAULT false` where they exist | avoid three-valued logic |
| Enumerations | `TEXT` + named `CHECK` | evolvable in Alembic; native `ENUM` requires type migrations |
| Soft delete | `trashed_at TIMESTAMPTZ NULL`; hard delete only through `purge_items` | M-04, §4 below |
| Constraint naming | `pk_`, `fk_`, `uq_`, `ck_`, `ix_` prefixes | reviewable diffs, stable error messages |

---

## 3. Per-table checklist

Legend: **R** = RESTRICT, **C** = CASCADE, **SN** = SET NULL. "Composite" means the FK also carries `account_id`.

### 3.1 Identity and access (module: users/auth)

| Table | PK | FKs (target · action) | Nullable / defaults | Unique / check | Index intent | Delete semantics | Planned tests |
|---|---|---|---|---|---|---|---|
| `accounts` | `id` | — | `name NOT NULL`; `created_at` default | `uq_accounts_slug` (if slug kept); `ck_accounts_name_not_blank` | slug lookup | no delete path in MVP | T-SCH-001 |
| `users` | `id` | — | `oidc_subject NOT NULL`; `email NOT NULL`; `disabled DEFAULT false`; `last_login_at NULL`; `position NULL` | `uq_users_oidc_subject`; `uq_users_email_lower` (expression); `ck_users_email_shape` (minimal) | login lookup | never hard-deleted; `disabled` instead | T-SCH-001, T-SCH-004 |
| `roles` | `id` | `account_id → accounts R` (nullable = system role) | `key NOT NULL`; `is_system DEFAULT false`; `description NULL` | `uq_roles_account_key` (NULLs distinct — see F-A04-02); `ck_roles_key_not_blank` | role list | R from `memberships` | T-SCH-002 |
| `role_permissions` | `(role_id, resource_type, action)` | `role_id → roles C` | all NOT NULL | `ck_role_permissions_action` ∈ 7 actions (`types.ts:44-51`); `ck_role_permissions_resource_not_blank` | by role | C with role | T-SCH-002 |
| `memberships` | `(user_id, account_id)` | `user_id → users R`; `account_id → accounts R`; `role_id → roles R` | `status NOT NULL DEFAULT 'active'` | `ck_memberships_status` ∈ (active, invited, disabled) | by account for member list | R (removing a user requires explicit membership delete) | T-SCH-003 |

### 3.2 Documents and folders (module: documents)

| Table | PK | FKs (target · action) | Nullable / defaults | Unique / check | Index intent | Delete semantics | Planned tests |
|---|---|---|---|---|---|---|---|
| `folders` | `id` | `account_id → accounts R`; `(parent_id, account_id) → folders (id, account_id) R`; `owner_user_id → users R` | `parent_id NULL` = root; `trashed_at NULL` | `ck_folders_no_self_parent`; root/child name uniqueness — F-A04-01 | `(account_id, parent_id)`; `(account_id, trashed_at)` | R while children exist; purge explicitly selects the subtree | T-SCH-005, T-SCH-006 |
| `documents` | `id` | `account_id → accounts R`; `(folder_id, account_id) → folders (id, account_id) R`; `owner_user_id → users R` | `folder_id NULL`; `category NULL`; `page_count NULL`; `review_state DEFAULT 'not_required'`; `version DEFAULT 1`; `trashed_at NULL` | `ck_documents_name_not_blank`; `ck_documents_size_positive`; `ck_documents_version_positive`; `ck_documents_review_state`; `ck_documents_source`; `ck_documents_storage_key_prefix`; name uniqueness — F-A04-01 | `(account_id, folder_id, name)` partial active; `(account_id, updated_at)`; `(account_id, content_sha256)` | soft delete; hard delete only via purge → cascades children | T-SCH-005…008 |
| `document_pages` | `(document_id, page_number)` | `(document_id, account_id) → documents (id, account_id) C` | `width_px/height_px NULL` until parsed; `page_number NOT NULL` | `ck_document_pages_number_positive` | order by page | C with document | T-SCH-007 |
| `document_languages` | `(document_id, language_code)` | `(document_id, account_id) → documents (id, account_id) C` | `language_code NOT NULL` | `ck_document_languages_code_shape` (BCP-47-ish, provisional) | by document | C with document | T-SCH-007 |
| `object_deletions` | `id` | `account_id → accounts R` | `attempts DEFAULT 0`; `completed_at NULL`; `last_error NULL` | `uq_object_deletions_pending_key` partial `WHERE completed_at IS NULL`; `ck_object_deletions_storage_key_prefix` | queue scan `WHERE completed_at IS NULL` | never cascaded from document; survives purge so cleanup can still run | T-SCH-009 |
| `idempotency_keys` | `(account_id, scope, key)` | `account_id → accounts R` | `expires_at NOT NULL`; `request_hash NOT NULL` | `ck_idempotency_scope_not_blank`; `ck_idempotency_key_not_blank` | PK lookup; expiry purge | expired rows deleted by maintenance job | T-SCH-010 |

### 3.3 OCR (module: ocr)

| Table | PK | FKs (target · action) | Nullable / defaults | Unique / check | Index intent | Delete semantics | Planned tests |
|---|---|---|---|---|---|---|---|
| `ocr_jobs` | `id` | `account_id → accounts R`; `(document_id, account_id) → documents (id, account_id) C` | `status DEFAULT 'pending'`; `attempt_count DEFAULT 0`; `max_attempts DEFAULT 3` (**value unapproved**); lease fields NULL | `uq_ocr_jobs_account_idempotency`; `ck_ocr_jobs_status`; `ck_ocr_jobs_attempt_range`; `ck_ocr_jobs_lease_all_or_none` | latest job per document; claim scan; lease expiry | C with document (purge) | T-SCH-011…013 |
| `ocr_job_attempts` | `id` | `(job_id, account_id) → ocr_jobs (id, account_id) C` | `finished_at NULL`; `error_code NULL`; `outcome NULL` | `uq_ocr_job_attempts_job_number`; `ck_ocr_job_attempts_number_positive` | attempt history | C with job | T-SCH-012 |
| `page_results` | `id` | `(job_id, account_id) → ocr_jobs (id, account_id) C`; `(document_id, account_id) → documents (id, account_id) C` | `normalized_text NULL`; `confidence NULL`; `model_revision NULL`; `duration_ms NULL` | `uq_page_results_job_page_attempt`; `ck_page_results_page_positive`; `ck_page_results_confidence_range` | result assembly by page | C with job | T-SCH-014 |

### 3.4 Extraction, review and developer access

| Table | PK | FKs (target · action) | Nullable / defaults | Unique / check | Index intent | Delete semantics | Planned tests |
|---|---|---|---|---|---|---|---|
| `extracted_fields` | `id` | `(document_id, account_id) → documents (id, account_id) C`; `source_result_id → page_results R` (nullable) | `page_number NULL`; `confidence NULL`; `value_kind NOT NULL` | `ck_extracted_fields_label_not_blank`; `ck_extracted_fields_value_kind` | by document/label | C with document | T-SCH-015 |
| `corrections` | `id` | `(document_id, account_id) → documents (id, account_id) C`; `(extracted_field_id, document_id) → extracted_fields (id, document_id) SN`; `actor_user_id → users R` | `extracted_field_id NULL`; `field_label NULL`; `previous_value NULL`; `new_value NULL`; `reason NULL` | `ck_corrections_target_present` (field row or label); no unique — append-only | `(document_id, created_at)` | C with document; note §5.2 | T-SCH-016 |
| `api_keys` | `id` | `account_id → accounts R`; `created_by_user_id → users R` | `expires_at NULL`; `last_used_at NULL`; `revoked_at NULL`; `status DEFAULT 'active'` | `uq_api_keys_prefix`; `uq_api_keys_verifier_hash`; `ck_api_keys_status` | key list per account | revoked, not deleted; usage keeps history | T-SCH-017 |
| `api_key_scopes` | `(api_key_id, scope)` | `api_key_id → api_keys C` | all NOT NULL | `ck_api_key_scopes_scope_not_blank` | by key | C with key | T-SCH-017 |
| `api_usage` | `id` | `account_id → accounts R`; `api_key_id → api_keys SN` | `api_key_id NULL`; `latency_ms NOT NULL`; `request_id NOT NULL` | `ck_api_usage_latency_non_negative`; `ck_api_usage_method`; `ck_api_usage_status_range` | `(account_id, occurred_at DESC)` | append-only; never cascaded | T-SCH-018 |
| `quota_policies` | `id` | `account_id → accounts R` | `effective_to NULL` | `uq_quota_policies_account_period_start`; `ck_quota_policies_limit_positive`; `ck_quota_policies_period` | policy lookup | R | T-SCH-019 |
| `usage_counters` | `(account_id, period_start)` | `account_id → accounts R` | `used DEFAULT 0` | `ck_usage_counters_used_non_negative` | PK + atomic upsert | R | T-SCH-020 |
| `audit_events` | `id` | `account_id → accounts R`; `actor_user_id → users R` (nullable) | `actor_user_id NULL`; `resource_id NULL`; `details DEFAULT '{}'` | `ck_audit_events_severity`; `ck_audit_events_actor_type` | `(account_id, occurred_at DESC)` | append-only; never cascaded | T-SCH-021 |

---

## 4. Delete and retention matrix

| Parent | Child | Proposed action | Why |
|---|---|---|---|
| `accounts` | everything tenant-owned | **RESTRICT** | account deletion is an administrative operation with data-retention implications; no UI or policy exists |
| `users` | memberships, documents.owner, corrections.actor, audit.actor | **RESTRICT** | users are disabled, not deleted; history must keep an actor |
| `roles` | `role_permissions` | **CASCADE** | permissions have no meaning without the role |
| `roles` | `memberships` | **RESTRICT** | cannot silently drop members |
| `folders` | `folders.parent_id` | **RESTRICT** | subtree purge must be explicit |
| `folders` | `documents.folder_id` | **RESTRICT** | folder must be emptied or explicitly purged first |
| `documents` | pages, languages, jobs, extracted fields, corrections | **CASCADE** | owned children; purge is one transaction after user intent |
| `ocr_jobs` | attempts, page results | **CASCADE** | owned by the job |
| `extracted_fields` | `corrections.extracted_field_id` | **SET NULL** | correction history survives removal of the field row |
| `api_keys` | `api_key_scopes` | **CASCADE** | scopes belong to the key |
| `api_keys` | `api_usage.api_key_id` | **SET NULL** | usage history is an audit record and must survive |
| `object_deletions` | — | never cascaded | the obligation outlives the document row |

**Retention:** no period is defined anywhere in the repository. `A02 Q17` proposed 30 days as an example only; this checklist asserts **no** value.

---

## 5. Cross-table invariants

1. **Tenant consistency.** Every composite FK guarantees a child's `account_id` equals its parent's. A row cannot be re-parented across accounts; a move operation updates only `folder_id` after verifying the target folder's `account_id`.
2. **Latest job.** `documents` status is derived; no `current_job_id`. Two jobs for one document may coexist after a manual retry; the newest `created_at` wins, ties broken by `id`.
3. **One active job per intent.** `uq_ocr_jobs_account_idempotency` makes replay return the existing job instead of inserting.
4. **Attempts.** `attempt_count` equals the number of `ocr_job_attempts` rows for the job; enforced in the service, checked in tests (a DB trigger would add hidden writes).
5. **Corrections.** Append-only. No `updated_at`; deleting a correction is not supported. The current value is the newest row per `(document_id, field_label)`.
6. **Quota.** `usage_counters` is updated with a single atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING`; `api_usage` is written separately and is **not** the enforcement source.
7. **Purge ordering.** Within the DB transaction: insert `object_deletions` rows → delete document rows. The R2 delete happens after commit. A crash between the two leaves a pending obligation, never an orphan without a record.

---

## 6. Findings requiring correction before migration

| ID | Finding | Proposed fix | Owner |
|---|---|---|---|
| F-A04-01 | **NULL parent breaks name uniqueness.** A unique index on `(account_id, folder_id, lower(name))` does not prevent two root-level documents because PostgreSQL treats `NULL` values as distinct | two partial unique indexes: one `WHERE folder_id IS NOT NULL`, one `WHERE folder_id IS NULL`; same pattern for `folders.parent_id` and `roles.account_id` for system roles | Vongvechika |
| F-A04-02 | `uq_roles_account_key` with `account_id NULL` for system roles does not prevent duplicate system role keys, for the same NULL-distinct reason | partial unique index `WHERE account_id IS NULL` on `lower(key)` | Vongvechika |
| F-A04-03 | `corrections.extracted_field_id` alone cannot prove the field belongs to the same document | composite FK `(extracted_field_id, document_id)` → `extracted_fields(id, document_id)` | Vongvechika |
| F-A04-04 | `usage_counters` and `quota_policies` have no rule for which policy applies when periods overlap | service resolves the currently effective policy; add a check that `effective_to` is null or after `effective_from`; overlap rule needs approval | Kimheang |
| F-A04-05 | `object_deletions` has no retry ceiling or next-attempt timestamp, so a permanently failing key would be retried forever | add `next_attempt_at` and `max_attempts`, mirroring job retry policy (values unapproved) | Vongvechika |

---

## 7. Values that must be approved elsewhere (do not hard-code)

| Value | Where used | Status |
|---|---|---|
| max upload size, allowed MIME list, max PDF pages | `documents` check / route validation | unapproved (`M-13`, A02 Q3) |
| `ocr_jobs.max_attempts` | retry policy | unapproved (D04; default 3 is illustrative) |
| lease length / heartbeat interval | `lease_expires_at` | unapproved |
| trash retention days | purge scheduling | unapproved (A02 Q17) |
| quota limits and period | `quota_policies` | unapproved (API_SECURITY:21) |
| R2 presigned lifetime | route layer | unapproved (Q12) |
| role vocabulary mapping | `roles.key` / `role_permissions` | unapproved (Q14, D1) |

---

## 8. Reviewer checklist (for Kimheang / Sokry)

| # | Check | Verdict |
|---|---|---|
| 1 | Every tenant-owned table carries `account_id` and a composite FK path to its parent | Pending |
| 2 | No FK uses bare `id` where a cross-account link would be possible | Pending |
| 3 | Nullable columns are justified, not accidental | Pending |
| 4 | Every `CASCADE` is limited to owned children inside one transaction | Pending |
| 5 | No account/user hard-delete path is implied | Pending |
| 6 | Unique constraints survive `NULL` semantics (F-A04-01/02) | Pending |
| 7 | Every index maps to a named query or worker step | Pending |
| 8 | No numeric business limit is asserted without approval | Pending |
| 9 | Purge ordering keeps DB and R2 consistent | Pending |
| 10 | Checklist matches A03 §5–§9 with no new entity invented | Pending |

---

## 9. Planned constraint tests (not executed)

| ID | Test | Expected |
|---|---|---|
| T-SCH-001 | migrate from empty schema | all tables/constraints created; no drift |
| T-SCH-002 | insert duplicate role key within one account | rejected by `uq_roles_account_key` |
| T-SCH-003 | insert membership for another account's role | rejected by FK + service check |
| T-SCH-004 | insert two users with same email different case | rejected by expression unique index |
| T-SCH-005 | create two root documents with the same name | rejected (F-A04-01 fix) |
| T-SCH-006 | set `folders.parent_id = id` | rejected by `ck_folders_no_self_parent` |
| T-SCH-007 | delete document with pages | rows cascade only after purge transaction |
| T-SCH-008 | attach document to another account's folder | rejected by composite FK |
| T-SCH-009 | purge document with failing R2 delete | `object_deletions` row stays pending |
| T-SCH-010 | replay same idempotency key | one job row; same job returned |
| T-SCH-011 | insert job with status `needs_review` | rejected by `ck_ocr_jobs_status` |
| T-SCH-012 | insert two attempts with same number | rejected by unique constraint |
| T-SCH-013 | insert job with lease_owner but no token | rejected by `ck_ocr_jobs_lease_all_or_none` |
| T-SCH-014 | insert confidence 1.5 | rejected |
| T-SCH-015 | insert field with empty label | rejected |
| T-SCH-016 | insert correction for another document's field | rejected by composite FK |
| T-SCH-017 | insert duplicate key prefix / scope | rejected |
| T-SCH-018 | insert negative latency | rejected |
| T-SCH-019 | insert overlapping quota periods | currently allowed → F-A04-04 |
| T-SCH-020 | 10 concurrent counter updates | final `used` equals number of accepted requests |
| T-SCH-021 | insert audit severity `debug` | rejected |

All rows are `NOT RUN`. They become real evidence only under `B04`/`H01` with a live PostgreSQL instance.

---

## 10. Acceptance result

| ID | Criterion | Result |
|---|---|---|
| AC-01 | All 22 baseline tables covered | Met — §3 |
| AC-02 | PK/FK/nullable/default/unique/check/index/delete per table | Met |
| AC-03 | Delete/retention matrix explicit | Met — §4 |
| AC-04 | No numeric business limit invented | Met — §7 |
| AC-05 | No SQL/ORM/migration produced | Met |
| AC-06 | Findings recorded instead of silently fixed | Met — §6 |
| AC-07 | Planned constraint tests identified | Met — §9 (all NOT RUN) |

**Status:** Design **Proposed** · Implementation **Not started** · Verification **Not run** · Review **Pending**.

---

## 11. Next step

Kimheang reviews §3, §4 and F-A04-01…05. `B-04` cannot clear until D5/D7 direction and the numeric limits in §7 are approved; until then this checklist is a design artifact, not a migration plan.
