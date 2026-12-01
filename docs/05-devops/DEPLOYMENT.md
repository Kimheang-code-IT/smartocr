# SmartOCR — Deployment and Operations

**Status:** Proposed deployment runbook; no deployment verified yet
**Owner:** Moeng Kimheang (infrastructure); Un Vongvechika (DB data integrity)

## Planned environments
- Local development: isolated configs, disposable test data and dev storage.
- Staging: HTTPS endpoint with synthetic/consented sample documents, real integration tests.
- Production: only after supervisor approval, code/security review, backup restore and monitoring.

## Components
Nginx/TLS reverse proxy → Next.js + FastAPI → PostgreSQL, R2 object store and background jobs → private Vast.ai/vLLM inference. Actual container count, queue technology, identity provider and ports remain design decisions.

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
Proposed: lint/types, backend unit tests, API contract/security checks, migration review and staging smoke tests. Do not mark gates passed until workflows exist and actually run.

## Operations checklist
Least-privilege secrets, log redaction, retention, monitoring/alerts, disk and DB growth, GPU cost budget, periodic backup restore drill, certificate renewal and TLS verification.

[Environment](ENVIRONMENT.md) · [Architecture](../02-architecture/SYSTEM_ARCHITECTURE.md)
