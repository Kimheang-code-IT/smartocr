# SmartOCR — API Design and Contract

**Status:** Proposed endpoint contracts; no implementation implied
**Owner:** Moeng Kimheang — all HTTP APIs, authentication/authorization and security

## Conventions
- Version under `/api/v1`; FastAPI-generated OpenAPI can provide `/openapi.json`, `/docs`, and `/redoc`.
- Use HTTPS, JSON responses and documented multipart upload endpoints as appropriate.
- Successful job creation should return 202 Accepted and job identifier when asynchronously queued; final semantics subject to implementation.
- Return 400 for malformed input, 401 unauthenticated, 403 forbidden, 404 not found/not visible, 409 conflict, 413 upload too large, 422 validation failure and 429 rate limited as appropriate.
- Unified error response (proposed): `{"error":{"code":"DOCUMENT_NOT_FOUND","message":"...","request_id":"..."}}`. No stack traces or secrets in responses.

## Candidate endpoints
| Method | Endpoint | Authorization |
|---|---|---|
| POST | `/api/v1/ocr/extract` | Approved developer API key/access token |
| GET | `/api/v1/ocr/jobs/{id}` | Owning account |
| GET | `/api/v1/ocr/jobs/{id}/result` | Owning account; completed only |
| GET | `/api/v1/documents` | Signed-in user with account scope |
| POST | `/api/v1/documents` | Signed-in user with upload permission |
| GET/PATCH/DELETE | `/api/v1/documents/{id}` | Owner or authorized admin |
| GET | `/api/v1/usage` | Authorized developer/account |
| POST/GET | `/api/v1/keys` | Signed-in developer session |
| DELETE | `/api/v1/keys/{id}` | Owner with appropriate privilege |
| GET | `/api/v1/reports` | Authenticated report permission |

## Example async job shapes — illustrative, NOT deployed
```json
{"job_id":"uuid","status":"queued","submitted_at":"ISO-8601"}
```
```json
{"job_id":"uuid","status":"completed","pages":[{"page":1,"text":"..."}]}
```

## Approved contract rules (2026-12-21)
Status: **no endpoint is implemented or verified**. `develop` and the provisional backend PR #64 contain no HTTP routes; the frontend runs on the mock adapter and its HTTP adapter returns `not_implemented`.

- **Status values** in responses: document `active`/`trashed`; job `pending`/`queued`/`processing`/`completed`/`failed`; review `needs_review`/`in_review`/`reviewed` on each result (see [OCR pipeline](OCR_PIPELINE.md)). No `cancelled`, no `not_processed`.
- **Upload limits** (PDF, PNG, JPEG; 20 MB; 50 pages; 10 files/batch) come from server config and are enforced server-side; 413 for size, 415/422 for type or corrupt content.
- **Idempotency:** `POST /api/v1/ocr/extract` requires an `Idempotency-Key` header; the same key returns the existing job. Retry and Reprocess reuse this endpoint and create a new job.
- **Conflict codes (409):** `invalid_transition`, `job_active`, `document_busy` (trash/delete while a job is active), `document_trashed`, `stale_version` (correction against an old version), `name_conflict`.
- **Confidence** is never returned unless a verified scoring method exists.
- **Authorization:** another account's resource → 404; same account without permission → 403 ([permission matrix](../04-security/SECURITY_DESIGN.md)).

**Contracts still to define** (requirement known, no path invented yet; Kimheang defines, Vongvechika confirms the service): upload limits read · model catalogue · authorized page preview / original download · result list per document · result read (raw + latest corrected) · promote current result · correction create and list · review status change · job list (OCR › History) · exports (TXT/JSON/CSV; Markdown after verification) · folders · bulk document actions · request logs · audit log · key rotation · profile/preferences · OIDC session · admin operations without document contents · FR-05 extraction read/correct. Out of scope for v1: Members, Billing, Assistant, Copy document, XLSX/PDF export (pending FR-08 decision).

## Mandatory contracts per route
Specify authentication mode, scopes/roles, request schema, file limit, response status and JSON schema, validation errors, object ownership, pagination, rate limit, idempotency, logging, examples and required tests. Do not allow API-key issuance using an unprivileged OCR API key.

## API/service separation
Kimheang controls routers and security dependencies; Vongvechika controls database/services/workers. Validate both boundaries and avoid returning raw ORM entities or private object URLs.

[API security](../04-security/API_SECURITY.md) · [Detailed requirements](../01-project/REQUIREMENTS.md) · [Workstream #56](https://github.com/Kimheang-code-IT/smartocr/issues/56)
