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

## Administration, support and subscription API — Proposed (2026-12-22)
Status: **Proposed**, not approved or implemented. The typed contract is `frontend/lib/api/admin-contracts.ts` (wire types + `ADMIN_ENDPOINTS` registry with method, path, required role, extra rules and error codes). Summary:
- **Auth:** `GET /api/v1/auth/session`, `POST /api/v1/auth/login|signup|logout`. Session in an HttpOnly, Secure, SameSite cookie; the browser stores no token and no role.
- **Platform admin** (`/api/v1/admin/...`): `overview`, `users` (+ `{id}`, `{id}/status`, `{id}/platform-role`), `workspaces` (+ `{id}/status`), `roles`, `permissions`, `plans`, `subscriptions`, `payments`, `invoices`, `usage`, `quotas`, `system/health`, `audit-logs`, `settings`. Requires a platform role (`admin` or `super_admin`); workspace roles never grant access.
- **Support:** `/api/v1/support/tickets` — users see their own tickets, platform admins all.
- **Workspace billing:** `/api/v1/workspaces/{workspace_id}/subscription` (+ `change`, `cancel`, `resume`), `/quota`, `/invoices`. Workspace id in the path so membership is checked before any data access.
- **Pagination:** `?page=1&page_size=25` (max 100) → `{items, page, page_size, total}`; filters are query params; unknown filters → 422.
- **Errors:** the unified body above; 401 unauthenticated, 403 role/rule violation (e.g. `last_super_admin`), 404 not found/not visible, 409 conflict, 422 validation.
- **Rules the backend must enforce** (mirrored for UX in `frontend/lib/permissions.ts`): admins can't modify other administrators (super admin only); nobody suspends or re-roles themselves; the last active super admin can't be demoted or suspended; only super admins change platform roles; platform-admin accounts can't be changed by workspace owners; suspension revokes sessions and API keys; every mutation is audited in the same transaction.
- **Subscriptions:** plans with monthly/annual prices (minor units), limits (OCR pages, API requests, storage, members, file size) and entitlements; statuses `trialing → active → past_due/canceled → expired`; upgrades effective now (prorated), downgrades at period end; no card data stored.
- **Tenant isolation:** frontend filtering is not isolation. Every repository query must be scoped by `workspace_id` from the authenticated membership, never from a client-supplied filter alone.

## Personal account and preferences API — Proposed (2026-12-22)
Status: **Proposed**, not approved or implemented. Typed in `frontend/lib/api/admin-contracts.ts` (`ADMIN_ENDPOINTS`, DTOs `ProfileDto`, `SecurityDto`, …); the mock in `frontend/lib/api/adapters/mock-account.ts` shows the expected behaviour and is covered by `frontend/tests/integration/account-settings.test.ts`.
- **Scope:** every route acts on the authenticated user only (`/api/v1/me/...`); no user id is ever taken from the client. Personal preferences are separate from workspace settings (`/workspaces/{id}/...`) and platform settings (`/admin/settings`).
- **Preferences:** `GET /api/v1/me/preferences` (defaults when nothing is stored; a read never writes), `PATCH /api/v1/me/preferences` (partial; nested sections `appearance`, `region`, `notifications`, `documents`, `privacy`). Any invalid or unknown field → 422 listing the fields, and nothing is saved. Mandatory notification channels (security; email for payment and subscription renewal) can't be turned off. Folder and model ids are checked against the workspace. Suggested storage for review by the database owner: table `user_preferences (user_id PK/FK users, version int, data jsonb, updated_at)` with server-side validation of the JSON.
- **Profile:** `GET|PATCH /api/v1/me/profile`, `PUT|DELETE /api/v1/me/avatar` (PNG/JPEG/WebP only, content-sniffed and re-encoded server-side, max 2 MB, private object storage).
- **Reauthentication:** `POST /api/v1/auth/reauthenticate` (rate limited) → short-lived token (5 min), sent as `X-Reauth-Token`. Required for email change, password change, revoking other sessions, clearing OCR history, deleting own documents and deleting the account; missing/expired → 401 `reauth_required`.
- **Email change:** `POST /api/v1/me/email` (reauth; 409 if the address is taken) sends a code to the new address; `POST /api/v1/me/email/confirm` swaps it; `DELETE /api/v1/me/email` cancels. The old address stays active until confirmed.
- **Security:** `GET /api/v1/me/security` (verification state, capabilities such as password change and 2FA with `available` + reason, providers, sessions, recent sign-ins), `POST /api/v1/me/password` (reauth; revokes other sessions; the demo answers 501 because no auth provider supports it yet), `DELETE /api/v1/me/sessions/{session_id}` (422 for the current session), `DELETE /api/v1/me/sessions` (reauth; all sessions except the calling one).
- **Privacy:** `GET /api/v1/me/export` (own data only; no passwords, key secrets or other members' data), `DELETE /api/v1/me/ocr-history` and `DELETE /api/v1/me/documents` (reauth; documents the user owns only; audited), `DELETE /api/v1/me` (reauth + typed email; 409 for the last workspace owner or last super admin; revokes sessions; audited). Legal, billing and security records are retained.

## Workspace content API — Proposed (2026-12-24)
Status: **Proposed**, not approved or implemented. The frontend client is written against it (`frontend/lib/api/adapters/http-adapter.ts`), with no backend to verify it yet. Methods, roles, rules and error codes are in `ADMIN_ENDPOINTS`.

- **Workspace:** the backend takes the open workspace from the session, never from the request. `PUT /auth/session/workspace` changes it.
- **Documents:** `/documents` (list, multipart upload; Proposed: PDF, images, Office, text, JSON, audio and video, with the content checked on the server; `415` otherwise), `/documents/{id}` (read, rename), `/documents/search`, `/documents/{id}/copy`, `/documents/{id}/extraction`, `/documents/move`, `/trash`, `/restore`, `/delete-forever`; `/folders`, `/folders/{id}/path`.
- **OCR:** `/documents/{id}/ocr-jobs` (start, list; PDF, PNG and JPEG only, `415` otherwise), `/ocr/jobs`, `/ocr/jobs/{id}`, `/ocr/jobs/{id}/result`, `/ocr/jobs/{id}/retry`.
- **Assistant:** `/assistant/threads`, `/assistant/messages`, and `/run` or `/cancel` on a proposed action. An answer may also carry `blocks` (`documents`, `statuses`, `fields`, `excerpt`, `folder`) and `suggestions`, and `thinking` (`steps`, `duration_ms`: what was checked, in plain words); closing the request cancels the question; `PUT /assistant/messages/{id}/rating` stores `up`, `down` or `null`.
- **Workspace administration:** `/keys`, `/members`, `/roles`, `/audit-logs`, `/invoices`, `/workspaces`.
- **Password reset:** `POST /auth/password-reset` emails a single-use code (15 minutes) and answers the same whether or not the account exists; `POST /auth/password-reset/confirm` takes the code and the new password, allows 5 wrong tries and ends all sessions. Both are rate limited.
- **Plan:** `GET /subscription` returns the open workspace's plan, status and limits. The admin lists `/admin/subscriptions`, `/admin/payments` and `/admin/invoices` carry the workspace name, so the screens need no second request.
- **Subscribe (owners only):** `POST /subscription/checkout` takes the plan, the cycle and the payment method, and returns the provider's hosted page. The price comes from the stored plan, and the plan starts when the provider confirms the payment. Yearly is 12 times the monthly price until the team decides on a discount.
- **Payment methods (owners only):** `/payment-methods` (list, add), `/payment-methods/{id}` (make default, delete). Adding returns the payment provider's hosted page, so card and account details never reach our API; only a label such as "Visa ending 4242" is stored. The provider and the accepted types (card, KHQR, bank transfer, PayPal) are not decided yet.
- **Reports:** `/reports`, `/reports/dashboard`, `/usage`, `/usage/events`, `/activity`.
- **Settings:** `/workspace-settings/{name}` and `/platform-settings/{name}` hold one JSON value each. `PUT` sends the version last read and gets `409` if it changed since.

Field names on a document (`extracted_fields`, `corrected_fields`) are data and are passed through unchanged.

## API/service separation
Kimheang controls routers and security dependencies; Vongvechika controls database/services/workers. Validate both boundaries and avoid returning raw ORM entities or private object URLs.

[API security](../04-security/API_SECURITY.md) · [Detailed requirements](../01-project/REQUIREMENTS.md) · [Workstream #56](https://github.com/Kimheang-code-IT/smartocr/issues/56)
