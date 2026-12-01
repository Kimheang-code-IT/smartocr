# SmartOCR — Development Setup

**Status:** Setup procedure draft; project source/build commands must be verified once implemented
**Owner:** Moeng Kimheang

## Prerequisites
A Git client, a supported Node.js version, Python and Docker/Compose, PostgreSQL access, GitHub repository permission and an editor. **Pin actual versions after initial implementation; do not assume a release number.** No GPU or cloud account is required to read documentation.

## Clone and branch
```powershell
git clone https://github.com/Kimheang-code-IT/smartocr.git
cd smartocr
git switch develop
git pull origin develop
```
These commands run in PowerShell after installing Git and authentication. Use `git status` to verify the branch and existing modifications.

## Proposed app layout — only create when approved
```text
frontend/        # Next.js app
backend/app/     # FastAPI routers, services, DB models
backend/tests/   # Pytest
infrastructure/  # Docker Compose, Nginx, deployment
docs/            # Architecture and academic evidence
```
The project currently contains planning documents and issues; **do not assume these application directories exist**.

## Configuration
Copy a future `.env.example` into an ignored local `.env`. Expected categories: DB connection, R2 endpoint/bucket/credentials, OIDC issuer/client, inference endpoint/token, API signing/credential settings. Never commit real values.

## Once application code exists
1. Install dependencies from committed lockfiles using documented commands.
2. Apply DB migrations to a disposable development database.
3. Start app and worker in development mode or Compose.
4. Verify health endpoint, migrations, auth failure and a consented sample document.
5. Run actual project lint/tests and record versions/results in [current state](../07-agent/CURRENT_STATE.md).

## Troubleshooting
- 401/403: verify OIDC/audience/session, roles and account ownership.
- DB unavailable: inspect Compose health, connection/port, migration status.
- R2 unauthorized: validate bucket permissions and secret scope, not logged secrets.
- OCR timeout: inspect worker queue, GPU reachability and request limits.

[Architecture](../02-architecture/SYSTEM_ARCHITECTURE.md) · [Environment](../05-devops/ENVIRONMENT.md) · [Git workflow](GIT_WORKFLOW.md)
