# SmartOCR — Integration review checklist

Status: Proposed supplement; canonical [architecture](SYSTEM_ARCHITECTURE.md), [API](API_DESIGN.md), database and security designs take precedence.

## Architecture
Exactly five proposed VPS containers: Nginx/TLS, Next.js, FastAPI modular monolith, OCR worker, PostgreSQL. External private R2, Vast.ai/vLLM/dots.mOCR and OIDC provider. Queue mechanism TBD; approve any sixth service. Preserve route/service/repository boundaries and typed frontend contracts; replace mock transport incrementally after verified API integration.

## API
Review /api/v1/ocr/extract (POST, 202), /ocr/jobs/{id} and /result, /documents CRUD, /usage, /keys and /reports under /api/v1. Define request/response schemas, auth scopes, ownership, pagination, limits, idempotency, error envelope/request ID and OpenAPI examples. Document rotation, correction, export and retry contracts before adding routes. Use appropriate 401/403/404/409/413/422/429 responses; never expose stack traces.

## Data and processing
Review users/accounts/memberships, folders/documents, jobs/results/corrections, classifications, events, keys, usage and audit records against existing schema. Define keys, constraints, indexes, tenant ownership, retention and Alembic migrations. Canonical job transitions must reconcile pending/queued/processing/completed/failed and needs_review; distinguish review from processing status if approved. Durable job claim, bounded retries, idempotency, recovery and transactional result persistence. Reconcile orphaned storage objects. Preserve original OCR output and correction versions.

## Security and inference
OIDC/session security, API-key protected verifiers, rotation/revocation, RBAC and ownership at API and data layers, safe upload/PDF rendering, private buckets, expiring authorized URLs, TLS, rate limits, redacted logs and secret management. Verify official model and vLLM compatibility, license, GPU memory, preprocessing, supported languages, concurrency and timeouts before choosing versions. Benchmark Khmer independently; multilingual support is not proof of Khmer accuracy.

## Operations
Separate local/staging/production, pinned compatible dependencies, CI checks, health checks, migrations, monitoring, backup/restore and rollback. Define RPO/RTO and test inference outages. No provider provisioning or deployment is claimed.
