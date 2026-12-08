# C01 / D01 / E01 — Schema input addendum (document metadata, job state, page results)

## 1. Identification

| Field | Value |
|---|---|
| Record IDs | `C01`, `D01`, `E01` (consolidated because they feed the same B03 core slice) |
| Title | Document-metadata invariants, job-state contract and page-result schema inputs |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-07 |
| Issue / requirement | #50, #52, #53 — issue text **UNVERIFIED** (no GitHub client, `B-01`) |
| Phase / week | P3 (Weeks 6–8 design) → feeds P4 Week 9 foundation |
| Status (design) | **Proposed** |
| Status (implementation) | **Not applicable** — no source or DDL in this record |
| Status (verification) | **Not run** — no executable artefact |
| Branch / commit / PR | `feature/49-backend-foundation`; locally committed 2026-12-08 as `9918e36` (C9 checkpoint, design only); no PR, not pushed |
| Reviewers | **Pending:** Kimheang (contracts/state), team/supervisor for D5/D8 |

**Why one record:** A03 §6.1/§7 already specify these entities and A04 §3 specifies their constraints. V2 asks C01/D01/E01 to be design inputs to A03/A04 before B03. Repeating A03/A04 in three new files would duplicate the source of truth; this record only records the task-level decisions, the gaps A03/A04 left open, and what must **not** be frozen.

**Scope:** invariants, state machine, result shape and normalization rules that B03 must respect.
**Non-scope:** SQL, ORM classes, Alembic revisions, API routes, approval of any open decision.

---

## 2. C01 — Document metadata invariants

### 2.1 Already decided in A03 (proposal, not approval)

`documents` (A03 §6.1): `id, account_id, owner_user_id, folder_id, name, mime_type, size_bytes, content_sha256, source, category, review_state, page_count, version, storage_key, created_at, updated_at, trashed_at`. There is deliberately **no** `ocr_status` column; status is derived from the latest job (A02 §9).

### 2.2 Invariants this task adds

| ID | Invariant | Rationale / source |
|---|---|---|
| C01-I1 | The original filename is stored in `name` and is never used to build an object key; `storage_key` is opaque and account-prefixed | C03, A02 §8 |
| C01-I2 | `mime_type` is the server-sniffed value, not the client-declared one | `M-13` |
| C01-I3 | `content_sha256` is computed over the stored bytes; uniqueness is **not** assumed (dedupe policy open, D8) | `M-05`, D8 |
| C01-I4 | `size_bytes > 0`; the actual maximum remains unapproved and must not appear in code as a constant | `M-13`, A04 §7 |
| C01-I5 | `review_state ∈ {not_required, pending, accepted}`; it is presentation state, never a job state | A02 §9, `M-07` |
| C01-I6 | `version` starts at 1 and increments on metadata mutation; clients send the expected version (F-A02-03, still open with Kimheang) | A02 §5 |
| C01-I7 | `trashed_at` is soft delete only; purge is a separate operation with an `object_deletions` obligation | A03 §9 |
| C01-I8 | `page_count` is written once during processing and is read on every list; it is derived-but-materialised | A03 §10.1 |
| C01-I9 | A document is always owned by a user of the **same** account; enforced by the composite tenant-key strategy, not only by code | A04 §5.1 |
| C01-I10 | `category` stays nullable with **no** CHECK until D7 is decided | A03 §11 `M-14` |

### 2.3 Values left open (must not be frozen by B03)

- Upload size limit, allowed MIME list, max PDF pages (A02 Q3, A04 §7).
- Whether `content_sha256` gets a unique index (D8).
- Trash retention period (A02 Q17) — no value exists anywhere.
- Folder depth cap.
- Whether `document_languages` enters the core slice (D5 provisional). **This record recommends excluding it from the first revision.**

**Acceptance result:** C01 actions are covered by reference; the one genuinely new output is the invariant list above. Design **Proposed**; no approval claimed.

---

## 3. D01 — Job state contract

### 3.1 Internal execution axis (proposal)

`ocr_jobs.status ∈ {pending, queued, processing, completed, failed}` — five values, from `OCR_PIPELINE.md:19` and A02 §9. `needs_review`, `not_processed` and `completed with review pending` are **not** job states.

### 3.2 Transition table (guards are mandatory in the service, not only in SQL)

| # | From → To | Trigger | Guard / atomic condition |
|---|---|---|---|
| D01-T1 | ∅ → `pending` | job created | `(account_id, idempotency_key)` unique; document exists in the same account |
| D01-T2 | `pending` → `queued` | submission transaction commits | document readable; no active job for the same intent |
| D01-T3 | `queued` → `processing` | claim | row locked; attempt < `max_attempts`; lease token issued |
| D01-T4 | `processing` → `completed` | worker finishes | matching `lease_token`; all pages terminal (E02 policy) |
| D01-T5 | `processing` → `queued` | retryable failure | matching lease; attempt < max; `next_retry_at` set |
| D01-T6 | `processing` → `failed` | terminal failure / attempts exhausted | matching lease; sanitized `last_error_code` |
| D01-T7 | `processing` → `queued` | lease expiry recovery | `lease_expires_at < now()`; fencing token rotated |
| D01-T8 | any → any | anything else | **rejected** (invalid transition) |

`completed` and `failed` are terminal; a re-run creates a **new job**, not a new attempt on the old row (A03 §6.4).

### 3.3 Lease and attempt fields (proposal, values unapproved)

`lease_owner`, `lease_token (UUID)`, `lease_expires_at`, `next_retry_at`, `attempt_count`, `max_attempts`, `last_error_code`, plus lifecycle timestamps. Lease length, heartbeat interval and `max_attempts` (illustrative default 3) require approval (D04, A04 §7). No worker code exists.

### 3.4 UI mapping (proposal — must be confirmed with Kimheang)

| Frontend `OcrStatus` (`frontend/lib/types.ts:12-18`) | Derivation |
|---|---|
| `not_processed` | no job for the document |
| `queued` | latest job `pending` or `queued` |
| `processing` | latest job `processing` |
| `needs_review` | latest job `completed` **and** `review_state = pending` |
| `completed` | latest job `completed` **and** `review_state ∈ {not_required, accepted}` |
| `failed` | latest job `failed` |

"Latest" = newest `created_at`, ties broken by `id` (A04 §5.2). No `cancelled` state exists in the MVP; the frontend `cancel` permission has no backend meaning yet.

**Acceptance result:** transition table and mapping exist; implementation and tests are not run. **Open:** D3 (queue mechanism) and D5 (output shape) must not be implied by any claim in the mapping.

---

## 4. E01 — Page indexing and source text

| ID | Proposal | Status |
|---|---|---|
| E01-P1 | `page_number` is **1-based** and unique per `(job_id, page_number, attempt_number)` | Proposed |
| E01-P2 | `raw_text` is the model output, stored once, **never updated**; a re-run inserts a new job/page row | Proposed |
| E01-P3 | `normalized_text` is stored in a separate nullable column; normalization never overwrites raw text | Proposed |
| E01-P4 | A `result_schema_version` is stored per result row (or per job, see below) | Proposed |
| E01-P5 | Unicode policy: store the raw string exactly as received (no NFC/NFKC transform on `raw_text`); normalization is an explicit, versioned operation on `normalized_text` | Proposed |
| E01-P6 | Provenance: `model_revision`, `unicode_policy`, `duration_ms`, `attempt_number`, `created_at` | Proposed |
| E01-P7 | Size/encoding limits are **not** invented here; they depend on the approved inference contract (D5) | Blocked |
| E01-P8 | A malformed/undecodable response is a page failure, not a partially persisted row | Proposed |

### 4.1 Unresolved detail for review

- **Where the schema version lives.** A per-job `result_schema_version` is cheaper; a per-page value tolerates mixed versions after partial reprocessing. This record recommends **per job** for the MVP, with a note that page rows inherit it. Not approved.
- **NFC vs NF KC for Khmer.** Khmer combining marks make this a real research question. No policy can be claimed without testing consented Khmer samples (D5/D9). The record only fixes the rule "raw is untouched; normalized is separate and versioned".
- **Confidence range.** A04 proposes `NUMERIC(5,4)` with a 0–1 CHECK, but the model may not emit confidence at all; nullable until `D5` is answered.

**Acceptance result:** E01 actions are addressed at design level; the Unicode/limit questions are explicitly deferred, not guessed.

---

## 5. What this record does NOT authorize

- No table, column, migration, model, test or fixture was created **by this record**.
- No D1–D9 decision is taken.
- B03 was later implemented as an **unapproved provisional draft** under `DEC-09` (see `B03-migration-plan-2026-12-07.md` §10). `B-04` (reviewed schema) and `R-08` (identity-model authorship) still mean it cannot be merged or treated as approved.

## 6. Next action

1. Kimheang reviews D01 §3.2–3.4 and C01 §2.2 (tenant/optimistic-concurrency points).
2. E01 §4.1 goes to the D5 discussion; no Unicode claim enters the thesis before measurement.
3. Then B03 can implement the core slice exactly as planned.
