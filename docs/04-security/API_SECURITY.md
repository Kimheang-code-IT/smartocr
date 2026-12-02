# SmartOCR — API Security Contract

**Status:** Proposed API security checklist; not a claim of implemented protections
**Owner:** Moeng Kimheang

## Authentication models
- Interactive web users: OIDC-validated identity through approved session/access-token design. Distinguish identity tokens from access tokens.
- External developer clients: scoped, account-bound API keys via `X-API-Key` for approved OCR endpoints.
- API key management (create/revoke/rotate): require privileged interactive user/session, not possession of any ordinary OCR key.
- Service-to-service inference: separate credential + network restrictions; never reuse user credentials.

## Authorization
Check account membership, role, resource owner and operation for **every endpoint**, not only navigation/UI. Document role-permission matrix for Admin, User, Developer. Return safe 403/404 responses and verify isolation in database services as well.

## Credential lifecycle
Generate cryptographically random keys; display once; store only a safe verifier (e.g. keyed/hashed representation), key prefix/ID, status, scopes, expiry and audit info; implement rotation/revocation without exposing original secrets. Set explicit TTL/token expiry and rotation policy when approved.

## Request protections
Pydantic schema validation; file type and content inspection; allowlisted file size/page count; pagination caps; query limits; anti-CSRF for session-cookie mutations; safe CORS; response escaping; TLS; audit request IDs; safe errors without stack traces.

## Limits and quotas
Define scope by account, API key and endpoint; atomically count usage; return 429 and documented retry guidance. Do not rely on only per-process memory if deployments have multiple workers; test concurrent requests, race conditions and bypasses.

## Mandatory test scenarios
Unauthenticated, expired token, wrong issuer/audience, revoked key, missing scope, cross-account document/job, key quota exceeded, high-concurrency quotas, malformed upload/PDF, invalid JSON, SQLi/XSS, CORS and CSRF as applicable, rate-limit and server-error redaction.

## Evidence of completion
Each route has threat notes, authorization rules, automated negative tests, OpenAPI security scheme and reviewer approval. Technical scope must be explained by student authors.

[API contracts](../02-architecture/API_DESIGN.md) · [Threat model](SECURITY_DESIGN.md) · [Public API issue #56](https://github.com/Kimheang-code-IT/smartocr/issues/56)
