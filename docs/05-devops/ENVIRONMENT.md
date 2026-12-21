# SmartOCR — Environment and Configuration Inventory

**Status:** Draft key inventory; real variable names must be synchronized with source code later
**Owner:** Moeng Kimheang

| Category | Candidate key/example placeholder | Notes |
|---|---|---|
| App | `APP_ENV=development` | Explicit dev/staging/production |
| DB | `DATABASE_URL=<secret>` | Use secret store; never commit |
| R2 | `R2_ENDPOINT=<url>`, `R2_BUCKET=<name>` | Private objects only |
| R2 auth | `R2_ACCESS_KEY_ID=<secret>`, `R2_SECRET_ACCESS_KEY=<secret>` | Least privilege |
| OIDC | `OIDC_ISSUER=<url>`, `OIDC_CLIENT_ID=<id>` | Verify issuer/audience |
| OIDC secret | `OIDC_CLIENT_SECRET=<secret>` | If confidential client chosen |
| OCR | `OCR_INFERENCE_URL=<url>`, `OCR_INFERENCE_TOKEN=<secret>` | TLS and network restrictions |
| Logs | `LOG_LEVEL=INFO` | Redact credentials/PII |
| URLs | `FRONTEND_ORIGIN=<origin>` | Allowlist only |
| OCR policy | `OCR_MAX_ATTEMPTS=3`, `OCR_RETRY_DELAYS_S=10,30`, `OCR_ATTEMPT_TIMEOUT_S=300`, `OCR_PAGE_TIMEOUT_S=<measure>`, `OCR_LEASE_S=360`, `OCR_MAX_ACTIVE_JOBS_PER_ACCOUNT=2` | Approved defaults (AD-17); confirm after performance tests |
| Upload policy | `UPLOAD_MAX_FILE_BYTES=20971520`, `UPLOAD_MAX_PDF_PAGES=50`, `UPLOAD_MAX_FILES_PER_BATCH=10`, `UPLOAD_ALLOWED_TYPES=application/pdf,image/png,image/jpeg` | Approved (AD-05); exposed read-only to the frontend |
| Keycloak (if PD-01 approved) | `OIDC_ISSUER=https://<host>/realms/<realm>`; discovery at `/.well-known/openid-configuration`, JWKS at `/protocol/openid-connect/certs` | Validate issuer, audience, expiry |

**All names are proposed**; do not copy blindly into an unimplemented app.

## Handling rules
- Commit `.env.example` with placeholders only, never `.env` or credentials.
- Rotate secrets after exposure; restrict access to relevant contributors/services.
- Separate R2 buckets and databases by environment and least privilege.
- Minimize credentials passed to CI jobs; prefer trusted secret injection.
- Document expected defaults, validation and fail-fast behavior for each setting.

## Verification
Developer can configure a clean local instance without a production secret, staging secrets are separate, missing required secrets cause safe startup errors, logs never echo values, and CI is reproducible.

[Deployment](DEPLOYMENT.md) · [Security](../04-security/SECURITY_DESIGN.md)
