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

**All names above are proposed**; do not copy blindly into an unimplemented app.

The frontend's own variables are implemented (`frontend/lib/config/runtime.ts`): `NEXT_PUBLIC_SMARTOCR_API_MODE`, `NEXT_PUBLIC_SMARTOCR_DEMO` and `NEXT_PUBLIC_SMARTOCR_API_BASE_URL`. They are listed in `frontend/.env.example`. For the values on Vercel, see [Deployment](DEPLOYMENT.md#frontend-on-vercel).

## Handling rules
- Commit `.env.example` with placeholders only, never `.env` or credentials.
- Rotate secrets after exposure; restrict access to relevant contributors/services.
- Separate R2 buckets and databases by environment and least privilege.
- Minimize credentials passed to CI jobs; prefer trusted secret injection.
- Document expected defaults, validation and fail-fast behavior for each setting.

## Verification
Developer can configure a clean local instance without a production secret, staging secrets are separate, missing required secrets cause safe startup errors, logs never echo values, and CI is reproducible.

[Deployment](DEPLOYMENT.md) · [Security](../04-security/SECURITY_DESIGN.md)
