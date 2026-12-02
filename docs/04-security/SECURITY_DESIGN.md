# SmartOCR — Security Architecture and Threat Model

**Status:** Proposed; formal threat-model review and security testing pending
**Owner:** Moeng Kimheang; data controls reviewed by Un Vongvechika

## Assets and trust boundaries
User identities/roles; private document images and OCR text; developer API credentials; PostgreSQL and R2 data; GPU inference endpoint; backups; audit history. Every browser, public API, worker and cloud network boundary is untrusted until authenticated and authorized.

## Threats and controls
| Threat | Design control | Verification |
|---|---|---|
| Unauthorized document/job access | Server-side RBAC and account/ownership queries | Cross-account API and service tests |
| Stolen or replayed tokens | Validate issuer/audience/expiry, least privilege, secure session handling | Expired/wrong-audience token tests |
| API key leakage | Hash verifier, display-once, rotation/revocation, scope/expiry | Revoked-key and log-scrub tests |
| SQL injection | ORM/parameterized queries, no string interpolation | Malicious filter/search cases |
| XSS through OCR text | Escape text and sanitize any permitted rich content | Script payload render tests |
| CSRF | CSRF protection when cookie-based state-changing sessions apply | Cross-origin request tests |
| Excessive upload/PDF | Type sniffing, size/pages limits, safe parsing, timeouts | Spoofed file, bomb/oversize tests |
| R2 disclosure | Private bucket, short-lived authorized retrieval | Anonymous/object-guess tests |
| GPU endpoint abuse | TLS, auth, restricted network, request limits, minimized logging | Unauthenticated requests blocked |
| Cross-tenant reports | Account-scoped aggregates, exports and caches | Export comparison across accounts |
| Backup leak | Encryption, access restrictions, retention, restore control | Access/restore review |

## Implementation boundaries
Kimheang owns HTTP security, OIDC, RBAC enforcement, API keys, scopes, rate limiting, response exposure, secrets and deployment. Vongvechika enforces safe storage and account-scoped repository queries as defense in depth. Security review is mandatory for schema changes affecting access.

## Evidence and incident handling
Maintain a security checklist, redacted audit examples, test cases and bug-resolution matrix. Do not log tokens, raw private documents or secrets. Design revocation, key rotation, backup access and incident response before deployment.

## Open decisions
OIDC identity provider, authorization model, data retention, permission roles, CORS origin allowlist, CSRF/session approach and file limits need explicit approval.

[API security](API_SECURITY.md) · [Testing](../06-testing/TEST_STRATEGY.md) · [Security issue #51](https://github.com/Kimheang-code-IT/smartocr/issues/51)
