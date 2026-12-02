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

## Mandatory contracts per route
Specify authentication mode, scopes/roles, request schema, file limit, response status and JSON schema, validation errors, object ownership, pagination, rate limit, idempotency, logging, examples and required tests. Do not allow API-key issuance using an unprivileged OCR API key.

## API/service separation
Kimheang controls routers and security dependencies; Vongvechika controls database/services/workers. Validate both boundaries and avoid returning raw ORM entities or private object URLs.

[API security](../04-security/API_SECURITY.md) · [Detailed requirements](../01-project/REQUIREMENTS.md) · [Workstream #56](https://github.com/Kimheang-code-IT/smartocr/issues/56)
