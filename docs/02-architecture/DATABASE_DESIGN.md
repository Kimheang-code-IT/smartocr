# SmartOCR — Database Design

**Status:** Proposed schema inventory; final ERD/migrations not yet verified
**Owner:** Un Vongvechika
**Review:** Moeng Kimheang (API/security), Seab Sokry (SDD)

## Candidate PostgreSQL entities
| Entity | Purpose | Key relationships |
|---|---|---|
| users | App identity mapped to OIDC subject | account memberships |
| accounts | Tenant/account boundary | users, documents, API keys |
| memberships / roles | Authorization mapping | users → accounts |
| documents | Private file metadata, status and owner | account, R2 object |
| document_pages | Per-page metadata and ordering | document |
| ocr_jobs | Queue lifecycle, retry state, model version | document, account |
| ocr_results | Text, confidence metadata, timing | job/page |
| extracted_fields | Structured form/invoice values | result/document |
| corrections | Human changes and audit trail | result, actor |
| api_keys | Hashed credential material, scopes and revocation | account |
| api_usage | Authorized request quota/accounting history | account/key |
| audit_events | Security-relevant actions with safe metadata | actor/account |

These names are **design candidates**, not confirmed database tables.

## Design and data integrity
- Use normalized schema (target 3NF), FKs, unique constraints, explicit nullable rules, UTC timestamps plus business locale handling.
- Index account-scoped access, document ownership, job status and date filters; verify query plans with representative test data.
- Preserve transactional consistency across job creation/status, document removal and extraction corrections.
- Prefer Alembic migrations with rollback notes; never rewrite migrations already deployed without review.
- R2 object keys/versions are stored in DB; actual document bytes remain in private object storage. Never store R2 secrets in rows.
- Use separate retention/deletion policies for documents, text, thumbnails and audit metadata.

## Security boundary
Never rely on API filter alone; repository/service queries must enforce account/document ownership. Verify no cross-account record retrieval, export or modification is possible.

## Required design evidence
Conceptual, logical and physical ERD; field/data dictionary; constraints; DB migration history; example queries and test results; normalization rationale; backup and restore evidence.

[System architecture](SYSTEM_ARCHITECTURE.md) · [Backend workstreams #50](https://github.com/Kimheang-code-IT/smartocr/issues/50) · [Test plan](../06-testing/TEST_STRATEGY.md)


## Dedicated standard logical ERD (2026-12-01)

[Open the SmartOCR 17-table PostgreSQL Entity Relationship Diagram in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=nQ-sDpM_u9DzM4YWQHykf&layout=canvas)

The dedicated ERD uses native entity/table blocks, typed columns, primary/foreign keys, and 25 FK relationship lines. The older combined Diagram 02 is no longer in the live Eraser workspace. The native logical ERD linked above is the current candidate data model; see the [18-diagram registry](ERASER_DIAGRAMS.md).

The expanded diagram includes **12 existing candidate entities** from this register, plus five **new proposals** to assess:

| Additional table | Why proposed | Approval status |
|---|---|---|
| `document_types` | Approved classification labels/field-schema versions | Proposed, not migrated |
| `document_classifications` | Classification provenance/confidence/history | Proposed, not migrated |
| `ocr_job_attempts` | Attempt timestamps/error codes for retries and recovery | Proposed, not migrated |
| `quota_policies` | Account-specific API request allowances per period | Proposed, not migrated |
| `export_jobs` | Optional asynchronous/report export audit | Proposed, not migrated |

**Candidate field design:** UUID primary keys, explicit account ownership FKs, OIDC subject uniqueness, unique membership per account/user, unique page number per document, signed timestamps in UTC (`TIMESTAMPTZ`), job status and model revision, private R2 object keys, stored API-key verifiers only, human correction history, and request/usage/audit records.

**Review gates before implementation:** Define exact 3NF logical/physical schema; tenant-safe composite FK constraints and transaction-level checks; account user/object ownership semantics; data type and NULL/CHECK/default rules; indexed access paths and pagination; job state and unique idempotency constraints; quota transaction semantics; object-deletion/retention behavior; export idempotency and R2 consistency; field value normalization versus JSONB; OCR result versioning; safe audit/PII retention; migration and restore tests. A link alone does **not** establish that these tables exist in the deployed database.

**Ownership:** Vongvechika owns schema and migrations; Kimheang reviews API security and account isolation; Sokry documents the students' verified design and evidence in the SDD.

## Approved status and result-versioning rules (2026-12-21)
Approved target behaviour ([DECISIONS](../01-project/DECISIONS.md) AD-02, AD-09, AD-16, AD-18). The schema below is **Proposed** and needs Vongvechika's review against the provisional PR #64 models before any migration; PR #64 is not modified by this document.

| Table / column | Rule | PR #64 today |
|---|---|---|
| `ocr_results` (new): `id`, `account_id`, `document_id`, `job_id` (unique), `final_attempt_number`, `mode`, `model_revision`, `review_status`, `reviewed_by`, `reviewed_at`, `created_at` | One row per **completed** job, written in the T4 transaction; never for a failed job. `review_status` IN (`needs_review`,`in_review`,`reviewed`) | Not present |
| `documents.current_result_id` (new, nullable) | Composite FK (`current_result_id`, `account_id`) → `ocr_results`; must belong to the same document. Set to the first successful result; later successes are candidates; only an Owner promotes | Not present |
| `documents.review_state` | **Replaced** by `ocr_results.review_status` (review is per result) | `not_required`/`pending`/`accepted` — conflicts |
| `result_corrections` (new): `result_id`, `version` (unique per result), `base_version`, corrected pages/fields, `author_user_id`, `created_at`, note | Append-only; stale `base_version` → `409 stale_version`. Corrections stay with their result when another result is promoted | Not present |
| `ocr_jobs.previous_job_id` (new, nullable) | Links Retry/Reprocess to the job it repeats | Not present |
| `page_results.raw_text` | Immutable model output | Present |
| `page_results.confidence` | Always `NULL` until a verified scoring method exists | Present (nullable) |
| `documents.trashed_at` | `active` = NULL, `trashed` = set; trash/delete blocked while a job is pending/queued/processing (row lock, see OCR pipeline) | Present; no active-job guard |
| Permanent delete | Owner only, from trash, no active job; audit event + storage-outbox row in one transaction; R2 object removed after commit | Not present |
| `audit_events` | `result.created`, `result.promoted` (from, to, actor), `result.corrected`, `result.reviewed`, job events | Not present |

`documents.version` (PR #64) is an optimistic-lock counter, not a result version. Results and corrections are deleted only with the document.

## Production design caveats (2026-12-01)
The logical ERD now labels timestamp fields `timestamptz` and shows proposed retry-lease, next-retry, and R2-cleanup metadata. These are **candidate fields**, not verified database migrations. The diagram comments describe necessary uniqueness, tenant-safe FK/ownership checks, check constraints, transactional quota counting and indexing; they are NOT a substitute for real PostgreSQL DDL, Alembic migrations, tested backups, and isolated restore drills. Review actual schema with Vongvechika before implementation or production approval.
