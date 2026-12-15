# D05/D06/E02: Worker integration, result persistence, findings R2–R7, storage readiness (implementation record)

| Field | Value |
|---|---|
| IDs | V2.0 **D05** (persist per-page output), **D06** (late-write refusal, fencing), **E01/E02** (raw vs normalized, attempt persistence), **C02.05** (storage contract), review finding **R2**; ADR-003 (D3, proposed) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-23`; student line-by-line review pending (not claimed) |
| Commits | `6fb707f` (R2), `090cc03` (attempt recording + worker step), `4f3a07a` (ADR-003 proposed), `2b270b2` (storage contract) |
| Design | **Proposed**, provisional. D3 **not** approved; `B-04`/`B-05`/`B-06`/`B-07`/`B-09`/`B-11` open |
| Verification | **Passed for stated tests**: full suite **408 passed** on disposable PostgreSQL 16.13 (`evidence-index/2026-12-15-D05-worker-pytest.md`) |

## 1. Between a queued job and persisted results

| Step | Needs D3? | State after this session |
|---|---|---|
| Claim a job + issue lease, open attempt row (D01-T3) | **Yes** | Not built; design in ADR-003 §4. Tests use the test-only `simulate_claim` |
| Exclusive ownership while processing | Partly | Fencing on write is **done** (token + `attempt_count` under `FOR UPDATE`) |
| Lease renewal / heartbeat | **Yes** | Not built (ADR-003 §4) |
| Run the attempt (engine, validation, normalization, classification) | No | **Done** (`run_attempt`, previous session) |
| Record success: pages + attempt row + `completed` (T4) | No | **Done** (`AttemptRecorder`) |
| Record retryable failure: `queued` + `next_retry_at` (T5) | No | **Done** |
| Record terminal failure (T6) | No | **Done** |
| Duplicate execution / re-send | No | **Done**: idempotent re-send; concurrent duplicate waits on the row lock |
| Stale worker after a newer attempt | No | **Done**: refused (`StaleAttempt`), nothing written |
| Crash recovery of expired leases (T7) | **Yes** | Not built; gap **`F-D06-01`**: the drafted table lacks lease-expiry → `failed` when the budget is spent |
| Retry scheduling honoured at claim | **Yes** | `next_retry_at` written; respecting it is part of the claim query (ADR-003) |
| Transaction boundaries | No | **Done**: no transaction while the engine runs; claim, record and recovery are separate short transactions |
| Joining step: claimed job → pages → attempt → record | No | **Done** (`process_claimed_job`), page images still injected (Kimheang's rendering) |

## 2. Result persistence (`app/modules/ocr/attempts.py`)

| Concern | Behaviour |
|---|---|
| Transactional | Pages, attempt row and job update in the caller's single unit of work; a failing page insert rolls all back (test 15) |
| Raw text | Stored exactly as decoded (`raw_text`) |
| Normalization provenance | `normalized_text` separate; `unicode_policy = "<form>;<version>"` (decision: the existing column holds both, no schema change) |
| Page ordering | Pages arrive sorted from `validate_page_results`; rows keyed by `(job, page, attempt)` |
| Duplicates | Unique `(job_id, page_number, attempt_number)`; fencing + idempotent re-send prevent a second set |
| Attempt ownership | Lease token **and** `attempt_count` must match; the attempt row is updated only for that token |
| Tenant isolation | Every statement filters on the claimed job's `account_id` (mutation M4 detected) |
| All-or-nothing | Only `completed` writes pages; partial results are not kept (E02 open) |
| D5 fields | `confidence`, `model_revision`, `duration_ms` left NULL: no output contract yet |
| Retry budget | The job's own `max_attempts` (fixed at submission) overrides the worker's configuration (mutation M3 detected). Found while designing: the two could otherwise disagree |

`StaleAttempt` is a worker-internal error (not a `DomainError`): the worker discards the result and moves on.

## 3. Findings R2–R7

| ID | Severity | Impact | Contract-neutral fix? | Disposition |
|---|---|---|---|---|
| **R2** | **High** (tenant integrity) | A user of account B, or a disabled member, could own documents/folders in account A; taking the owner from the actor does not prove membership of the **target** account | Yes: read `memberships` | **Fixed** `6fb707f`: `users.membership.require_active_member` (active only, `FOR SHARE`), called by document and folder `add`; refusal `PermissionDenied(reason=not_an_active_member)`; tests failed first |
| R4 | Medium (functional gap) | API-key callers cannot upload (no owning user) | No: needs a rule (service user? key creator?) | Open, Kimheang |
| R5 | Low | OCR repository reads `documents`; now also documents/folders read `memberships` | Not without losing the same-transaction lock | Open; both reads are listed for the boundary review |
| R6 | Medium | A client retry of an upload creates a second document (no idempotency column) | No: deduplicating by name/hash would invent a policy | Open, schema review (Q7) |
| R7 | Low | Concurrent folder renames: last write wins | No: needs a `version` column | Open, schema review |

Also checked: `OcrSubmissionService` has no owner, so R2 does not apply to it. Who may start OCR stays with the `Authorizer` (Kimheang).

## 4. Storage integration requirements (Cloudflare R2)

Done now: `StoragePortContract` (8 checks), passed by the in-memory fake. The R2 adapter must pass the same class (C02.06).

| Area | Exact requirement | Status / blocker |
|---|---|---|
| Library | boto3 (S3 API) or a minimal SigV4 client | `B-06` (dependency approval) |
| Configuration | Account endpoint `https://<account>.r2.cloudflarestorage.com`, bucket name, region `auto`, connect/read timeouts | `B-11`; values pending |
| Credentials | Bucket-scoped access key ID + secret from the secret store/env (`.env.example` placeholder only); never logged; no account-wide token | `B-11`, Kimheang (DevOps) |
| Private access | Bucket not public; no permanent URLs; downloads via short-lived presigned URLs or a proxied stream | A02 Q12 (Kimheang) |
| Upload | `put` with explicit `ContentLength`, the sniffed `ContentType`, keys from `build_document_key` only; refuse a mismatched length (contract 03) | Adapter work |
| Download | `get` returns a stream the **caller closes** (contract 01); bounded reads via `read_object_bytes` | Adapter work |
| Integrity | SHA-256 recorded at intake; `verify_stored_object` after upload or on read. Optionally send `x-amz-checksum-sha256` (R2 supports it) | Adapter work |
| Errors | Network/5xx/throttle → `StorageUnavailableError`; 404 → `ObjectMissingError`; messages without keys or URLs | Adapter work |
| Delete | `delete` returns whether an object existed; idempotent (contract 05); S3 `DeleteObject` does not report existence, so the adapter needs `head` first, or the bool semantics must change (`F-C02-02`) | Review (`F-C02-02`) |
| Compensation | Already in the upload service; a failed compensating delete gives an obligation to the injected sink | Durable `object_deletions` table: schema review |
| Orphan reconciliation (C06) | Needs a **list** operation (not in `StoragePort`), the obligations table, and a retention rule | Port extension + schema + retention review |

## 5. Tests

| Module | Count | Notes |
|---|---|---|
| `test_d05_attempt_recording_db.py` | 13 db | outcomes, fencing, late worker, idempotent and concurrent re-send, rollback, tenant filter, end to end (upload → results), job budget, storage failure while opening pages |
| `test_d05_attempts_static.py` | 1 | no claim/lease-issuing code before D3 |
| R2 tests `s3_db_45`, `s4_db_46` | 2 db | failed before the fix |
| `test_storage_contract_memory.py` | 8 | contract on the fake |

Mutation checks (originals restored, `cmp`-identical): attempt recorder 5/5 (token fencing, idempotent path, job budget, account filter, `FOR UPDATE`).

## 6. Limitations

- **No real worker loop.** Without the D3 claim, nothing moves a `queued` job to `processing` outside tests.
- Simulated claim in tests: the claim SQL itself is unverified until implemented.
- No real engine, page renderer or R2; all fakes.
- Fixture memberships use a throwaway test role; real roles are Q14.
- Unapproved schema (`B-04`); no CI (`B-08`).

## 7. Defence questions (for the student)

1. Why is a matching lease token not enough on its own, and why is `attempt_count` also checked?
2. What happens when a worker commits its result, crashes, and sends it again?
3. Why must recovery send an exhausted job to `failed` (`F-D06-01`)?
4. Why does `process_claimed_job` use the job's `max_attempts` rather than the worker's?
5. Why does the owner-membership check use `FOR SHARE`?
6. What does the storage contract guarantee about who closes a downloaded stream?

## 8. Change history

| Date | Change |
|---|---|
| 2026-12-15 | Implemented and verified (AI-drafted, `DEC-23`) |
| 2026-12-15 | Review follow-up: `F-D05-01` (conflicting re-send accepted as replay) and `F-D05-02` (retry on the final attempt) fixed in `e67a904`; see `E02-results-reports-lifecycle-2026-12-15.md` §2 |
