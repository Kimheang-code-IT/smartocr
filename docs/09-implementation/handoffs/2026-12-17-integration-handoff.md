# Integration handoff: backend services → routes, auth, worker, inference, R2 (2026-12-17)

| Field | Value |
|---|---|
| From | Un Vongvechika (@Ladychka); drafted by Claude Code under `DEC-26` |
| To | Moeng Kimheang (@Kimheang-code-IT) |
| Status | **Sent by the owner 2026-12-23 14:15** together with `2026-12-07-Kimheang-schema-review-request.md`, message "this is for ur review kimheang" (owner-pasted transcript; channel and time zone not stated). **Awaiting Kimheang's reply.** Nothing here is approved |
| Branch | `feature/49-backend-foundation` (local; push pending the owner) |
| Builds on | `2026-12-07-Kimheang-schema-review-request.md` (still unanswered: `B-04`/`B-05`), A02 service sheet, ADR-003, `MVP-workflow-demo-2026-12-15.md` §5 |

This page only points to existing records and lists who provides what. Details live in the linked records.

## 1. What exists and can be called today (all provisional, synthetic-tested)

| Service (module) | Methods | Action names passed to `Authorizer` |
|---|---|---|
| `DocumentUploadService` (`documents/upload_service.py`) | `upload(actor, stream, UploadRequest)` | `documents.upload` |
| `DocumentService` (`documents/service.py`) | `list_documents`, `get_document`, `rename_document`, `trash_documents`, `restore_documents` | `documents.list/get/rename/trash/restore` |
| `OcrSubmissionService` (`ocr/service.py`) | `start_job(actor, document_id, idempotency_key)`, `get_job` | `ocr.start`, `ocr.read` |
| `OcrResultService` (`ocr/result_reader.py`) | `document_view(actor, document_id)` → status + page text | `ocr.read` |
| `ReportRepository` (`reports/repository.py`) | `account_snapshot(scope)` ("as of now" counts) | — (your service decides) |
| `process_claimed_job` (`ocr/attempts.py`) | worker step for one `ClaimedJob` | — (worker identity) |
| `audit_document_objects` (`documents/object_audit.py`) | dry-run storage check | — (operator) |

Errors are typed `DomainError`s (`app/shared/errors.py`): `PermissionDenied`, `ResourceNotFound`, `ValidationFailed`, `Conflict`, `UnsupportedMediaType`, `PayloadTooLarge`, `StorageUnavailable`. Each carries `details` with `field` / `reason`. A working example of every call: `backend/tests/test_mvp_workflow_db.py`.

## 2. Requirements by area

| Area | Kimheang provides | Vongvechika provides | Reference |
|---|---|---|---|
| **FastAPI routes** | Routes, request/response schemas, OpenAPI, HTTP mapping of the typed errors (Q2), `Idempotency-Key` transport (Q7), the 202 vs 204 choice for long operations (Q18) | Stable service signatures; error `details` fields; review of each route's service usage | A02 §4–§6, §11; section 1 above |
| **ActorContext and authorization** | Build `ActorContext` **only** from verified credentials; **check that the actor's membership in `account_id` is active** (`S-ISO-01`); implement `Authorizer.authorize(actor, action, *, resource=None)`; the role vocabulary (Q14); the R4 rule for API-key owners | Services call `authorize` before any write and pass `actor.scope()` only; owner membership check (R2) | `app/shared/context.py`, `app/shared/authorization.py`; ISO record §1.3 |
| **Job claiming, renewal, recovery** | Agree on ADR-003 (with the team and supervisor); lease length vs inference timeout; worker container | After D3 approval: claim/renew/recover module + worker loop producing `ClaimedJob`; T7b rule (F-D06-01) | ADR-003 §4, §8; `ClaimedJob` in `ocr/attempts.py` |
| **OCR inference adapter** | `OcrEngine.recognize(image: BinaryIO, *, page_number: int) -> bytes` (UTF-8 raw text); raise `TransientEngineError` (timeouts, 5xx, GPU busy) or `PermanentEngineError` (unreadable input); timeouts; `PageSource` rendering PDF/images into page images; one real versioned sample response (D5) | Classification, validation, normalization, persistence (done); limits E01-P7 once D5 is known | `ocr/processing.py` docstring; D05 record §1 |
| **Cloudflare R2 adapter** | Bucket, scoped credentials in the secret store, `.env.example` placeholders, network/timeout settings (`B-11`); library approval (`B-06`) | The adapter implementing `StoragePort`, passing `tests/storage_contract.py`; presigned-URL policy questions | D05 record §4; `app/shared/storage/port.py` |
| **Correction history** | Frontend/API contract for corrections, including the `version` token (F-A02-03); schema review | Table design (recommended `page_corrections`, append-only) and repository, **after** approval | MVP record §5 item 2; E03/E04 |
| **Frontend status mapping** | Confirm Q10: `not_processed/queued/processing/needs_review/completed/failed` derived from the latest job + `review_state`; adapter change in `frontend/lib/types.ts` | `derive_status` (done); the trigger that sets `review_state='pending'` once agreed (MVP record §5 item 11) | `ocr/result_reader.py`; A02 §9 |

## 3. Open review items that touch your boundary

1. **Cross-module reads.** `documents` and `folders` repositories call `users.membership.require_active_member`, and the OCR repository reads `documents`. A02 line 80 asked repositories not to query `users` directly. This needs your decision: keep these reads (they hold a same-transaction lock), or move them behind an approved service interface. Review finding R5.
2. **Denial semantics** (`S-ISO-02`): not found vs empty list for foreign ids. These follow from E05.04.
3. **Test runner** `backend/scripts/run_db_tests.py`: please review it for CI use (`B-08`). It adds no dependency.

## 4. What is still the owner's to do

- Review all AI-drafted code line by line.
- Write the folder service (walkthrough: ISO record §3). **Done 2026-12-23** as a `DEC-28` AI-drafted slice (`folder_service.py` + 11 db tests, full suite 480 passed); the student's own review and understanding remain outstanding.
- Send this handoff and push the branch. **Handoff sent 2026-12-23 14:15; the branch is still not pushed.**

## 5. Storage and OCR integration gaps (added 2026-12-17, `DEC-27`)

### 5.1 R2 adapter: verified facts and remaining requirements

| Item | Fact or requirement |
|---|---|
| Content length | Upload already passes an exact `content_length` to `put` (`storage/upload.py`), which the S3 `PutObject` API requires; files are read into memory up to the intake limit first |
| Contract | The adapter must pass `tests/storage_contract.py` (8 checks) unchanged, as the in-memory fake does |
| Delete semantics | `StoragePort.delete` returns "did it exist?"; S3 `DeleteObject` does not say. The adapter needs a `head` first, or the port changes to return nothing (`F-C02-02`, review) |
| Errors | 404 → `ObjectMissingError`; network/5xx/throttling → `StorageUnavailableError`. The worker now classifies these as `source_missing` (final) and `storage_unavailable` (retry) |
| Account boundary | Keys come only from `build_document_key(account_id, …)`; the DB CHECK enforces the prefix; the audit re-checks it per object. The adapter must not accept any other key shape |
| Not yet possible | Orphan detection needs a `list` operation on the port (C06) |
| Still needed | `B-06` (library: boto3 or a minimal signer), `B-11` (bucket, scoped credentials in the secret store, `.env.example` placeholders). **No bucket has been contacted** |

### 5.2 OCR pipeline: interface gaps

| Stage | Exists | Gap | Owner |
|---|---|---|---|
| Claim → worker | `ClaimedJob` | No `storage_key`/`mime_type` in it (ADR-003 Q-02) | Vongvechika, after D3 |
| Page generation | `PageSource.open() -> BinaryIO` protocol | No renderer: PDF → page images, images → one page; page count unknown before rendering | **Kimheang** |
| Page facts | `documents.page_count`, `document_pages` table | **Nothing writes them.** Decide who writes them: the renderer, or the recorder on completion | Kimheang + Vongvechika |
| Inference | `OcrEngine.recognize(image, *, page_number) -> bytes` | Adapter, timeouts, transient vs permanent error mapping, one real versioned response (D5) | **Kimheang** |
| Validation / normalization | `validate_page_results`, `normalize_text` (NFC, versioned) | Limits E01-P7 from the real response | Vongvechika after D5 |
| Persistence | `AttemptRecorder` (fencing, replay, F-ISO-01) | Partial-page policy (E02, currently all or nothing) | Team |
| Status | `OcrResultService.document_view` | Q10 confirmation; who sets `review_state='pending'` | Kimheang + team |
