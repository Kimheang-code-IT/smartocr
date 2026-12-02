# SmartOCR — Team Responsibilities and Decision Rights

**Status:** Team-confirmed as of 2026-12-01
**Owner:** Seab Sokry
**Private repo:** Kimheang-code-IT/smartocr

| Person | GitHub | Owns | Must coordinate with |
|---|---|---|---|
| Moeng Kimheang | @Kimheang-code-IT | Frontend, **all HTTP APIs and API security**, identity/access rules, OpenAPI, API keys/quotas, OCR GPU/vLLM integration, deployment and CI | Vongvechika on data/service contracts; Sokry on docs |
| Un Vongvechika | @Ladychka | PostgreSQL/SQLAlchemy/Alembic, domain services, workers, storage-service persistence, jobs, migrations, DB tests | Kimheang on every API/service contract |
| Seab Sokry | @SOKRY2025 | Student-authored proposal, SRS/SDD, thesis/logbook, technical manuals and test report coordination | Both engineers for verified facts and evidence |

**Collaboration boundary:** Kimheang designs API requests/responses, route validation, authentication/authorization, rate limits, security tests and public API. Vongvechika designs underlying DB/repository, business rules, transactions and worker services. Both enforce data ownership defensively. Academic research, user testing and oral defense are shared.

## Decisions
- Requirement scope: all three + supervisor for academic commitments.
- API endpoints, security architecture, public contract: Kimheang, reviewed by Vongvechika.
- DB schema, migrations and service APIs: Vongvechika, reviewed by Kimheang.
- Academic formatting, evidence and references: Sokry, reviewed by team and supervisor.
- Deployment/release: Kimheang, only after QA evidence and teammate review.

## Contribution evidence
Each team member must author meaningful work, link commits/PRs where applicable, demonstrate ownership and explain their actual contribution during the defense. Documentation work must not replace individual participation in research or technical understanding.

## GitHub access
Repository and GitHub Projects memberships are separate. Verify both before assigning GitHub issues. Do not place student IDs, private emails or phone numbers into repository content.

[Backend workstreams](../BACKEND_WORKSTREAMS.md) · [Git workflow](../03-development/GIT_WORKFLOW.md)
