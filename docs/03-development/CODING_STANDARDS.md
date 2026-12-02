# SmartOCR — Coding Standards

**Status:** Proposed conventions; confirm when the actual codebase exists
**Owner:** Moeng Kimheang, reviewed by Un Vongvechika

## General
Keep modules small, typed, readable and testable. Name functions for business intent. Separate route validation/authorization from services and persistence. Avoid duplicated business rules, broad exception swallowing, hardcoded secrets, local timezone assumptions and silent fallbacks.

## Frontend (Next.js / TypeScript)
- Use strict TypeScript; reusable components and consistent shadcn/Tailwind conventions.
- Validate form input and handle loading/error/empty states.
- Centralize API client interfaces; do not embed credentials or R2 secrets in client bundles.
- Escape and safely render OCR text; avoid unsafe HTML; maintain keyboard accessibility.

## FastAPI HTTP layer — Kimheang
- Typed Pydantic input/output schemas; explicit HTTP status/error models.
- Central authorization dependencies, scopes, object ownership and rate limits.
- Async calls only when suitable; avoid blocking the request thread for OCR.
- Document OpenAPI contracts; prefer pagination/limits and structured request IDs.

## Service/DB/worker layer — Vongvechika
- Database transactions with clear commit/rollback ownership.
- Repository queries always scoped by account; use parameters/ORM safely.
- Alembic schema changes reviewed for data-loss and rollback.
- Worker tasks idempotent, bounded retries, recorded state transitions.
- No circular dependencies between DB/services/API.

## Testing and review
Add tests for success, invalid input, permissions, failures and boundaries. PR must link an issue, include test command/evidence and identify changed data/privacy behavior. Never claim a pass without execution. Keep AI assistance within university restrictions and require each student to explain own work.

## Decision log
When standards change, record why, when, by whom and affected files. Avoid fake version numbers, unverified performance targets and undocumented changes.

[Git workflow](GIT_WORKFLOW.md) · [Test strategy](../06-testing/TEST_STRATEGY.md)
