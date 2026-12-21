# SmartOCR — OCR Processing Pipeline

**Status:** Status model, retry policy and upload limits Approved 2026-12-21 (not implemented); model capability and GPU reliability require experimental validation
**Owner:** Moeng Kimheang (model/inference); Un Vongvechika (worker/persistence)

```mermaid
flowchart LR
  Upload[Validated upload] --> R2[Private object storage]
  R2 --> Queue[Queued OCR job]
  Queue --> Pre[Safe PDF/page processing]
  Pre --> Model[dots.mOCR via vLLM on Vast.ai]
  Model --> Parse[Normalize and validate output]
  Parse --> Save[Store per-page results]
  Save --> Review[User preview and correction]
  Queue --> Fail[Bounded retry / failure handling]
```

## Status model (Approved 2026-12-21 — [DECISIONS](../01-project/DECISIONS.md) AD-02, AD-15, AD-16)
Three independent fields. Every transition not listed is rejected with `409 invalid_transition`. A document with no job shows the derived label "Not processed" (not a stored state). No `cancelled` state in v1.

**OCR job** (`ocr_jobs.status`; matches PR #64 `lifecycle.py`, D01-T1…T8):

| # | From → to | Trigger | Guard |
|---|---|---|---|
| T1 | (new) → `pending` | Start OCR, Retry or Reprocess | Document active; unique (`account_id`, `idempotency_key`); stores `previous_job_id` |
| T2 | `pending` → `queued` | Submission transaction commits | Same transaction as T1 |
| T3 | `queued` → `processing` | Worker claims (`FOR UPDATE SKIP LOCKED`) | `next_retry_at` passed; account below active limit; lease issued; `attempt_count` + 1 |
| T4 | `processing` → `completed` | All pages stored | Current lease token; result row written in the same transaction |
| T5 | `processing` → `queued` | Transient error | Current lease; attempts remain; `next_retry_at` set |
| T6 | `processing` → `failed` | Permanent error or attempts exhausted | Current lease; `last_error_code` set |
| T7 | `processing` → `queued` | Lease expired (worker lost) | Recovery sweeper; rotates lease; counts as an attempt; T6 `worker_lost` if none remain |
| T8 | anything else | — | Rejected; `completed`/`failed` are terminal |

**Human review** (per OCR result): (new) → `needs_review` when T4 creates the result; `needs_review` → `in_review` on the first saved correction; `needs_review`/`in_review` → `reviewed` on Owner approval; `reviewed` → `in_review` when a correction is saved after approval.

**Document:** (new) → `active` after intake checks; `active` → `trashed` only with no pending/queued/processing job (`409 document_busy`); `trashed` → `active` when the parent folder is active; `trashed` → removed (Owner, no active job). Starting OCR on a trashed document returns `409 document_trashed`.

**Race safeguards:** submission reads the document row `FOR SHARE`; trash and delete read it `FOR UPDATE` and check for active jobs in the same transaction. Delete-forever writes the audit event and a storage-outbox row in that transaction; the R2 object is removed only after commit, with retries. Worker writes check the lease token in the `WHERE` clause.

## Retry, timeout and concurrency (Approved defaults, AD-17 — confirm after performance tests)
| Setting (proposed key) | Default |
|---|---|
| `OCR_MAX_ATTEMPTS` (copied to `ocr_jobs.max_attempts` at creation) | 3, including the first |
| `OCR_RETRY_DELAYS_S` | `10,30` |
| `OCR_ATTEMPT_TIMEOUT_S` | 300 |
| `OCR_PAGE_TIMEOUT_S` | unset until measured |
| `OCR_LEASE_S` | attempt timeout + 60; renewed while the worker is alive |
| `OCR_MAX_ACTIVE_JOBS_PER_ACCOUNT` | 2 |
| `UPLOAD_MAX_FILES_PER_BATCH` | 10 |

Retried (transient): `model_unavailable`, `model_timeout`, `rate_limited`, `storage_unavailable`, `worker_lost`, `attempt_timeout`, `internal`. Never retried (permanent): `unsupported_type`, `corrupt_file`, `encrypted_pdf`, `too_many_pages`, `file_too_large`, `invalid_output`. Exhaustion ends in `failed` with `attempts_exhausted`; each attempt row keeps its own code. Worst case per job ≈ 3 × 300 s + 40 s. Idempotency: the client sends `Idempotency-Key` per file submission; the same key returns the existing job. A second job for a document with an active job is rejected `409 job_active`. Audit events: `job.created`, `job.retry_scheduled`, `job.completed`, `job.failed`, `job.recovered`, `job.manual_retry`.

**Before production:** time 1-, 10-, 25- and 50-page PDFs (English and Khmer, 200 DPI) on the pinned model; a 50-page PDF must finish inside the attempt timeout or the value is changed. Record GPU, VRAM, vLLM version and model revision.

## Upload validation (Approved, AD-05)
PDF, PNG, JPEG only, detected from file content (PR #64 `intake.py` sniffing), not from the extension; 20 MB per file; 50 pages per PDF; 10 files per batch; all limits from server configuration and returned to the frontend for display. Reject empty, corrupt or encrypted PDFs and decompression bombs at intake, before a job exists. Store the SHA-256 (`documents.content_sha256`) and warn on duplicates within the account ("Open existing result" / "Process again"). A batch is per-file: one rejected file never blocks the others. Securely fetch only the authorized R2 object; keep original PDF page order and provenance.

## Model capability limits (AD-06 – AD-09)
dots.mOCR is shown as fixed model information. The official model card does not state Khmer support, confidence scores, automatic language detection or GPU memory needs, so none is claimed. Document language is stored as metadata and never sent to the model. The "Full document" and "Plain text" modes stay hidden until their mapping to the model's prompt modes is verified on the pinned revision. `page_results.confidence` stays `NULL`. Khmer and English are evaluated separately.

## Inference
Pin/test the model revision and tokenizer; confirm vLLM supports the chosen model deployment path and image/multipage handling. Encrypt inference traffic; restrict GPU endpoint, enforce timeouts, avoid exposing customer documents in logs. If inference is unavailable, retry within budget and return an actionable status.

## Output
Store original extracted text per page, model revision, extraction timestamp, correction versions, Unicode normalization policy and optional field schemas. Keep model raw output for reproducibility only if privacy and retention policy permit it.

## Evaluation
Define consented held-out Khmer/English samples and baseline OCR systems, compute CER/WER consistently, inspect Khmer grapheme/Unicode segmentation effects, report field precision/recall/F1 and end-to-end latency/cost. **No predefined accuracy claim is supported yet.**

## Acceptance
Valid/invalid inputs, account isolation, PDF page order, retries, duplicate submission, GPU outage, malformed output and editable corrections have recorded tests.

[Architecture](SYSTEM_ARCHITECTURE.md) · [Evaluation](../06-testing/OCR_EVALUATION.md) · [Workstream #53](https://github.com/Kimheang-code-IT/smartocr/issues/53)
