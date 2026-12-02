# SmartOCR — Backend Workstreams & GitHub Handoff

> The tasks are planning documents for a student-authored implementation, not evidence that SmartOCR has been developed. They follow the 20-week AUB/FST thesis lifecycle.

## Ownership
| Member | Responsibility | GitHub |
|---|---|---|
| Moeng Kimheang | **All API routes and security**, frontend, OCR model integration, Vast.ai/vLLM, DevOps | @Kimheang-code-IT |
| Un Vongvechika | PostgreSQL and persistence, SQLAlchemy/Alembic, domain services, background workers, R2 storage service | @Ladychka |
| Seab Sokry | Student-authored thesis coordination, SRS/SDD and research reports, evidence and manuals | @SOKRY2025 (repository membership to be verified) |

**Boundary:** Kimheang implements HTTP API contracts, validation, authentication/authorization, public developer API, rate limiting and secured routing; Vongvechika supplies the service/repository/worker interfaces consumed by those routes. Both are responsible for preventing cross-account data exposure and testing integration.

## Detailed GitHub module issues

| Workstream | Issue | Lead | Description |
|---|---|---|---|
| BE-01 Foundation | #49 | Vongvechika | FastAPI service internals, settings, transactions, application architecture |
| BE-02 Database | #50 | Vongvechika | Normalization, migrations, constraints, models, indexes |
| BE-03 Security | #51 | Kimheang | OIDC, session management, RBAC, ownership checks |
| BE-04 Documents | #52 | Shared | Upload/API security (Kimheang), R2/storage service (Vongvechika) |
| BE-05 OCR pipeline | #53 | Shared | GPU/vLLM/inference (Kimheang), queue/worker and persistence (Vongvechika) |
| BE-06 AI extraction | #54 | Shared | Protected endpoints/model integration (Kimheang); extraction schema/service (Vongvechika) |
| BE-07 Search/reporting | #55 | Shared | Query services (Vongvechika), API/exports/auth (Kimheang) |
| BE-08 Public OCR API | #56 | Kimheang | API keys, quotas, OpenAPI, async endpoints, API authorization |
| BE-09 DevOps | #57 | Kimheang | Docker, VPS/GPU network, CI/CD, TLS, backup/restore |
| BE-10 Verification | #58 | Shared | Tests, API contracts, OCR metrics, staging integration and defense evidence |

The issue descriptions contain specific checkboxes, acceptance criteria and student ownership. Use those checklists instead of generating duplicate issue series.

## Development stages
| Academic phase | Work |
|---|---|
| Weeks 6–8 | SRS, API contracts, database and job schemas, security threat model |
| Week 9 | Project foundations, PostgreSQL migrations, GPU/vLLM baseline, frontend scaffold |
| Week 10 | OIDC/RBAC, R2, secure upload, inference integration |
| Week 11 | Document upload + OCR job + result preview demonstrable; **>=60% core-feature supervisor checkpoint** |
| Weeks 12–13 | Multipage OCR, job results, document history, ownership, search |
| Weeks 14–15 | Classification/extraction, reports/exports, public OCR API/keys/quota |
| Week 16 | Staging deployment, integration, regression and scope freeze |
| Weeks 17–18 | QA, security, OCR CER/WER/F1 metrics, UAT/SUS, bug matrix |
| Weeks 17–19 | Student-authored thesis documentation in parallel |
| Week 20 | Demo, code review and defense |

## API ownership contract
- Version routes under `/api/v1`, expose OpenAPI/Swagger/ReDoc.
- `POST /api/v1/ocr/extract` submits validated documents; return an asynchronous job handle when accepted.
- `GET /api/v1/ocr/jobs/{id}` checks state with ownership enforcement.
- `GET /api/v1/ocr/jobs/{id}/result` retrieves authorized completed output.
- `GET /api/v1/usage`, `POST /api/v1/keys`, `GET /api/v1/keys`, `DELETE /api/v1/keys/{id}` require appropriate account/developer authorization.
- Support a well-documented `X-API-Key` mechanism and any Bearer-token flows only when appropriate; never confuse OIDC identity tokens with API access tokens.
- Rate limits and quotas must be atomic, enforced server-side and scoped to the right account. Preserve audit history and protect secrets.
- Standardize response models, error codes, pagination, idempotency, timeout handling and retry limits.

## Agent operating procedure
1. Read `AGENTS.md` and the specific assigned GitHub issue before proposing changes.
2. Inspect relevant code, schemas, and test fixtures; do not assume modules already exist.
3. Identify task owner and week, missing dependencies and acceptance criteria.
4. Provide student developers with explanations, debugging, design review and test guidance in accordance with FST's AI policy; do not write the full application or thesis for them.
5. Ask for evidence and link owner-created PR, test output, benchmark data and relevant docs.
6. Close a task only after reviewer acceptance; keep blocked tasks open with causes.
7. Never expose personal contact details, student identifiers, auth secrets or unconsented source documents.

## GitHub Projects board
The repository contains 47 original academic issues and 10 backend workstream issues (57 issues at the time of this update). The Projects board is a separate resource; use the updated `project-management/setup-project.ps1` or a compatible authorized GitHub Projects tool. Member repository access and Projects access may need independent grants.

## Academic policy note
FST prohibits full-thesis and full-system generation by AI. The agent should help with task review, debugging and understanding, with each student authoring and explaining their own contributions.
