# SmartOCR — Requirements Baseline (Group 11)

**Status:** Proposed technical scope supplied by the team. This is a requirements register for student review, **not a completed thesis or implementation**.
**Title:** Design and Development of an AI-Powered Multilingual Document Processing and Management System Using Optical Character Recognition (OCR).

## Team and responsibilities
| Member | Role |
|---|---|
| Moeng Kimheang | Frontend, **all REST API and security**, OAuth/OIDC + RBAC enforcement, API keys, OCR inference deployment, DevOps |
| Un Vongvechika | PostgreSQL, ORM/migrations, backend domain services, workers, R2 storage service and persistence |
| Seab Sokry | Proposal, SRS/SDD, academic and testing records, user/admin documentation, final deliverables |
All three conduct research, design review, evaluation and final defense. Check repository/project invitations before assigning Sokry.

## Technology baseline
- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui
- Backend: Python, FastAPI, PostgreSQL; planned SQLAlchemy/Alembic
- OCR: dots.mOCR inference served via vLLM; GPU on Vast.ai
- Application hosting: Hostinger VPS with Nginx/HTTPS
- Files: private Cloudflare R2 S3-compatible storage
- Auth: OAuth 2.0 + OpenID Connect with role-based authorization
- Public API: versioned REST/OpenAPI 3.x; Swagger UI and ReDoc
- API controls: API keys, usage quotas, rate limiting, audit logs
- Operations: Docker, Docker Compose, GitHub Actions, private GitHub

## Functional requirements
| ID | Module | Required behavior | Main responsibility |
|---|---|---|---|
| FR-01 | OCR upload | Upload valid images/PDFs with limits, content inspection and user ownership | Kimheang API; Vongvechika service |
| FR-02 | OCR processing | Extract Khmer and English text via queued jobs, retries, status/result | Kimheang inference/API; Vongvechika worker |
| FR-03 | Review | Preview OCR text/pages, edit, validate and preserve correction history | Kimheang UI/API; Vongvechika persistence |
| FR-04 | Classification | Classify invoices, receipts and forms; record confidence/evaluation | Joint |
| FR-05 | Field extraction | Names, dates, invoice IDs, money and structured JSON with validation | Joint |
| FR-06 | AI assistant | Summarize, translate Khmer/English and answer document questions where permitted | Kimheang API/inference; Vongvechika retrieval |
| FR-07 | Document management | CRUD, private R2 files, categories, history, search/filter/pagination | Kimheang API; Vongvechika domain/DB |
| FR-08 | Exports | Excel/CSV/PDF documents and filtered reports | Kimheang API/UI; Vongvechika queries |
| FR-09 | Dashboard | Counts, categories, failure/success, processing time, usage and OCR evaluation | Kimheang UI/API; Vongvechika aggregates |
| FR-10 | User administration | OIDC login, Admin/User/Developer RBAC, audit and permission checks | Kimheang security; Vongvechika data models |
| FR-11 | Developer portal | Generate, list, rotate, revoke keys; quota/usage screens | Kimheang API/UI; Vongvechika records |
| FR-12 | Public OCR API | Authorized, versioned upload, async status and result APIs | Kimheang |
| FR-13 | Operations | Docker Compose, TLS, CI, logging, backups and restore | Kimheang; Vongvechika DB backup support |

## Candidate API contract
These endpoints are **proposed**; approve request/response models and error conventions in SDD:
| Method | Route | Auth | Purpose |
|---|---|---|---|
| POST | `/api/v1/ocr/extract` | Developer API key or authorized access token | Submit document |
| GET | `/api/v1/ocr/jobs/{id}` | Authorized account | Check job |
| GET | `/api/v1/ocr/jobs/{id}/result` | Authorized account | Retrieve completed output |
| GET | `/api/v1/usage` | Developer account | View usage |
| POST | `/api/v1/keys` | Developer web session/access token | Generate API key |
| GET | `/api/v1/keys` | Developer web session/access token | List key metadata |
| DELETE | `/api/v1/keys/{id}` | Developer web session/access token | Revoke key |
| GET | `/docs`, `/redoc`, `/openapi.json` | Configurable; secure sensitive operations | API docs |
Do not expose key creation to a simple OCR API key unless explicitly approved in security design. Enforce account isolation for documents, jobs and usage.

## Non-functional acceptance requirements
- Security: OIDC validation, server-side RBAC and ownership checks, safe file limits, private storage, HTTPS, secret isolation, prepared queries, CORS/CSRF according to session mode, XSS-safe rendering and auditable security events.
- Data: normalized PostgreSQL schema, foreign keys, transaction integrity, migrations, restore-verified backup.
- Performance/reliability: measure per-page OCR latency, queue wait, API timings, GPU memory/cost, failure rate and retry behavior; **performance targets are not yet approved**.
- Evaluation: Khmer/English separated CER and WER, field F1 where applicable; record dataset permissions, splits, Unicode normalization and baselines; **do not assume dots.mOCR meets Khmer targets before testing**.
- UI: responsive mobile/tablet/desktop, understandable errors, loading and empty states.
- API: standardized JSON errors, correct HTTP status codes, key rotation, quotas/rate limiting, pagination and OpenAPI.
- Testing: unit, integration, security, OCR benchmark, 8–10 participant UAT with SUS survey and evidence.

## Scope control / open decisions
1. Which OIDC identity provider?
2. Which queue/worker, inference timeout, PDF page and file limits?
3. How many document classes and which required extraction fields?
4. Which LLM supports AI assistant tasks? OCR parser alone does not establish chat/translation quality.
5. Production hosting cost and Vast.ai availability expectations?
6. What exact features constitute >=60% core prototype at academic Week 11?
7. Thesis 5 vs 6 chapters, APA vs IEEE: obtain supervisor decision.
8. Actual calendar start/deadline and final approved MVP/P2 scope.
9. External/public API security and retention policy for uploaded customer documents.

## Academic milestones and issues
- Academic issues #1–#7, detailed phase issues #8–#47 (except duplicate closed #28).
- Backend workstream issues #49–#58 with full checklists.
- Development and academic work must remain student-authored. Agent support is limited by FST AI usage policy; do not auto-generate the whole system or thesis.

## Definition of done for each task
- Acceptance criteria verified with real tests/evidence
- Code review and permission checks where applicable
- Student-owner explanation ready for defense
- Documentation updates handed to Sokry
- PR and issue links preserved; supervisor approval recorded when needed
