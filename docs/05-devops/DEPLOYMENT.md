# SmartOCR — Deployment and Operations

**Status:** Proposed deployment runbook; no deployment verified yet
**Owner:** Moeng Kimheang (infrastructure); Un Vongvechika (DB data integrity)

## Planned environments
- Local development: isolated configs, disposable test data and dev storage.
- Staging: HTTPS endpoint with synthetic/consented sample documents, real integration tests.
- Production: only after supervisor approval, code/security review, backup restore and monitoring.

## Components
Five containers on the application VPS: Nginx (TLS) → Next.js + FastAPI → OCR worker → PostgreSQL. The job queue is the PostgreSQL job table (AD-27), so no broker container. External: private Cloudflare R2, Vast.ai GPU running vLLM + dots.mOCR. Identity: Keycloak proposed; self-hosting it is a sixth container (2 GB memory limit recommended by Keycloak) and needs approval first ([DECISIONS](../01-project/DECISIONS.md) PD-01). Ports remain a design decision.

## Deployment requirements (2026-12-21)
- **No public deployment** until real sign-in, the API-level negative authorization tests, private R2 access, the model licence questions (AD-26, supervisor review) and an end-to-end OCR integration test are verified.
- Pin and record: model revision, vLLM version, GPU type and VRAM, Keycloak version (if adopted), image digests.
- Retry, timeout and concurrency defaults (AD-17) are confirmed only after the large-PDF timing tests in the [OCR pipeline](../02-architecture/OCR_PIPELINE.md).
- `staging` is updated only at the first QA milestone.

## Deployment sequence
1. Review PRs, test outputs, configuration and secret sources.
2. Verify database backup and migration plan in staging.
3. Build versioned images and scan for credentials.
4. Deploy infrastructure with private DB networking, health probes and minimum permissions.
5. Run DB migrations only after backup; verify integrity and startup.
6. Verify API health, OIDC/RBAC, R2 permissions, GPU inference and representative job.
7. Check HTTPS, logs, rate limits, storage and export access isolation.
8. Capture release tag, build digest, test evidence and fallback plan.

## Recovery
Stop traffic/rollback application image if needed; never blindly downgrade DB schema. Coordinate DB restore with Vongvechika and validate R2 consistency. See [backup recovery](BACKUP_RECOVERY.md).

## CI/CD quality gates
Frontend CI (`.github/workflows/ci.yml`, PR #67): `pnpm install --frozen-lockfile`, `typecheck`, `lint`, `test`, `build` on pull requests to `develop`/`staging`/`main` and pushes to `develop`/`main`. Still proposed: backend pytest against PostgreSQL (after PR #64), API contract/security checks, migration review and staging smoke tests. Do not mark gates passed until workflows exist and actually run.

**Branch protection is unavailable:** GitHub returns HTTP 403 for branch protection and rulesets on this private repository without GitHub Pro (checked 2026-12-21). Required checks and reviews cannot be enforced; CI results are advisory and the "no direct pushes to `main`" rule is a team convention.

## Operations checklist
Least-privilege secrets, log redaction, retention, monitoring/alerts, disk and DB growth, GPU cost budget, periodic backup restore drill, certificate renewal and TLS verification.

[Environment](ENVIRONMENT.md) · [Architecture](../02-architecture/SYSTEM_ARCHITECTURE.md)
