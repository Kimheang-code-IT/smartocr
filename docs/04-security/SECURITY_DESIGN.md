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

## Roles and permission matrix (roles Approved 2026-12-21, AD-19; matrix detail Proposed)
Account roles: **Owner**, **Developer**, **Member**. **Platform Administrator** is separate and never sees document contents. While organization management is deferred, each account has one user acting as Owner. "Own" = documents the user uploaded (recommended default for OD-05).

| Action | Owner | Developer | Member | Platform Admin |
|---|---|---|---|---|
| Upload documents | Yes | Yes | Yes | No |
| Start OCR, Retry, Reprocess | All account | Own | Own | No |
| View documents, previews, results | All | Own | Own | **No** |
| Correct results / export | All | Own | Own | No |
| Approve review, promote current result | Yes | No | No | No |
| Rename, move, folders | All | Own | Own | No |
| Trash, restore, delete forever | Yes | No | No | No |
| API keys (create, rotate, revoke) | All account keys | Own keys | No | No |
| Usage and reports | Account | Own + own keys | Own | Platform totals, no document names |
| Request logs / account audit | Yes / Yes | Own keys / No | No / No | Redacted operational events |
| Platform users, health, processing operations | No | No | No | Yes |

**Enforcement:** a FastAPI dependency resolves user, account and role on every request and checks the permission (read from `role_permissions` per request); repositories always apply PR #64's account `Scope` plus an owner filter for "Own" roles. Another account's resource → 404; same account without permission → 403. API keys never exceed their creator's role and never reach admin actions. Hiding navigation in the frontend is presentation only.

**Required negative tests (API level):** N1 cross-account IDs (document, job, result, correction, export, preview, key) → 404 · N2 Member reading another member's document → 404 · N3 Member/Developer approve, promote, trash, restore, delete forever → 403 · N4 Developer revoking another user's key → 404 · N5 Platform Admin reading bytes, previews, OCR text, corrections or exports → 403 · N6 unauthenticated → 401 · N7 revoked/expired key → 401 · N8 disabled membership → 403 · N9 Member calling admin endpoints or opening `/admin` → 403 · N10 delete forever on an active document or one with a running job → 409 · N11 expired preview link → 403 · N12 read-only key uploading or starting OCR → 403.

## Open decisions
Identity provider: **Keycloak proposed** ([DECISIONS](../01-project/DECISIONS.md) PD-01), blocked on the sixth-container decision. Still open: data retention, CORS origin allowlist, CSRF/session approach. File limits and roles are approved (AD-05, AD-19).

[API security](API_SECURITY.md) · [Testing](../06-testing/TEST_STRATEGY.md) · [Security issue #51](https://github.com/Kimheang-code-IT/smartocr/issues/51)
