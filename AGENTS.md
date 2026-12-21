# SmartOCR — Agent & Contributor Instructions

## Read first
- [Documentation index](docs/README.md) for all 26 structured guides and original documents.
- [Current State](docs/07-agent/CURRENT_STATE.md) for dated verified facts — inspect code/PRs to confirm before acting.
- [Agent workflow](docs/07-agent/AGENT_WORKFLOW.md) and [Agent handoff](docs/07-agent/AGENT_HANDOFF.md) for session steps.
- [Requirements](docs/01-project/REQUIREMENTS.md), [system architecture](docs/02-architecture/SYSTEM_ARCHITECTURE.md), [API design](docs/02-architecture/API_DESIGN.md), and [team roles](docs/01-project/TEAM_ROLES.md) for authoritative scope.
- For technical tasks, read only relevant module design, source code and GitHub issue; don't load every document by default.
- Frontend lives in `frontend/` (standalone pnpm app); Next.js-specific agent rules are in `frontend/AGENTS.md`, the backend module plan in `backend/README.md`.

This repository belongs to **AUB Faculty of Science and Technology, Group 11**, a 3-student academic thesis project.
**Thesis:** Design and Development of an AI-Powered Multilingual Document Processing and Management System Using Optical Character Recognition (OCR).

### Mandatory academic integrity
The FST rules prohibit AI-generated complete theses or complete software systems. AI tools are permitted for debugging and English grammar assistance. An agent must **not autonomously generate or deliver the whole thesis or full application**; it may explain designs, review requirements, diagnose errors, analyze diffs, and help students understand issues within the university's policy. Students must write, understand and defend their own work line-by-line. Ask a supervisor to clarify any other AI-assisted coding use before proceeding.

## Team-owned responsibilities (confirmed 2026-12-01)
- **@Kimheang-code-IT — Moeng Kimheang:** project coordination, **frontend**, **all HTTP/REST APIs and API contracts**, **all API authentication/authorization and security**, public developer platform, inference/Vast.ai/vLLM integration and **DevOps/CI/CD**.
- **@Ladychka — Un Vongvechika:** PostgreSQL design, SQLAlchemy, Alembic, service/repository layer, document metadata and persistence, background workers, storage service, transaction logic, database tests. **Do not implement new public API routes or security policies without Kimheang's review**.
- **@SOKRY2025 — Seab Sokry:** proposal, SRS/SDD, university research process, reports, user/API documentation coordination, logbooks, testing records and defense materials. Coordinate student-written academic content; do not have AI generate full thesis chapters.
- Research experiments, integration, evaluation, defense prep and code understanding are shared.

## GitHub workflow
- Repo: `Kimheang-code-IT/smartocr` (PRIVATE).
- Branches: `main` release; `staging` QA; `develop` integration; `feature/<issue-number>-short-title` feature work.
- Use pull requests; no direct main pushes after bootstrap. Avoid modifying collaborators' in-progress changes.
- Existing academic milestones: issues **#1–#7**; initial tasks **#8–#47**; backend workstreams **#49–#58**. Issue #48 is a documentation PR, not a task.
- Every issue/PR must include owner, phase/week, scope, acceptance tests, dependency notes, evidence and documentation handoff.
- Preserve existing code and instructions; inspect branch and commits before making changes.
- Don't claim features or tests pass without executing them; record actual results and limitations.

## Official university phases
- P1 W1–2: team formation/FST-01
- P2 W3–5: 8–15-page proposal, >=3 comparison systems, proposal defense
- P3 W6–8: SRS/FR/NFR, UML, 3NF schema, ERD/data dictionary, Figma, SDD
- P4 W9–16: implementation, **W11 checkpoint >=60% core features**
- P5 W17–18: unit, integration, security, UAT with 8–10 users, SUS, bug matrix
- P6 W17–19: thesis report and similarity <20%
- P7 W20: final defense and deliverables
The orientation shows 5 chapters/APA while the FST manual shows 6 chapters/IEEE rubric; **supervisor confirmation required**. Do not silently reconcile.

## Planned technology stack (not proof of deployed implementation)
Next.js, TypeScript, Tailwind, shadcn/ui, FastAPI, Python, PostgreSQL, dots.mOCR served with vLLM on Vast.ai, Cloudflare R2, OAuth2/OIDC, RBAC, public REST/OpenAPI, Docker Compose, GitHub Actions, Nginx/TLS on Hostinger VPS. No model quality, provider configuration, or production readiness is assumed until verified.

## Architecture ownership and minimum quality gates
- Kimheang: Next.js and web integration, FastAPI **route/API layer** and public API contracts, security middleware/dependencies, Swagger/ReDoc and rate limits, inference gateway, GPU networking, containers/deployment.
- Vongvechika: domain services, query/repository layer and migrations, worker queue & job lifecycle, private object-storage service, transaction/idempotency logic, database unit tests.
- No leaking storage credentials or API keys; store only salted/hashed or otherwise protected API key verifiers; TLS and role checks for every document/job/result; enforce account ownership at repository/service boundaries as a defense-in-depth measure.
- Upload checks: allowed file types plus actual content, size, PDF page limits, timeouts, decompression safety, private R2 buckets, no public document URLs by default.
- Async job states: pending/queued/processing/completed/failed; retries bounded; idempotent processing and recovery; no unverifiable availability/accuracy claims. Review status is a separate per-result field (needs_review/in_review/reviewed); approved decisions live in [docs/01-project/DECISIONS.md](docs/01-project/DECISIONS.md).
- Validate against held-out consented Khmer & English documents; report CER/WER and field extraction metrics with evaluation methodology.
- Tests: pytest for backend; frontend lint/types/tests as added; PR checks, authorization and failure paths before release.

## Cross-app academic documentation workflow
- Google Docs thesis register: [docs/08-thesis/GOOGLE_DOCS_REGISTER.md](docs/08-thesis/GOOGLE_DOCS_REGISTER.md). Fetch live Google Docs before writing; never trust old copies.
- Eraser diagram register: [docs/02-architecture/ERASER_DIAGRAMS.md](docs/02-architecture/ERASER_DIAGRAMS.md). Inspect the live diagram before proposing changes.
- Canonical relationship: **GitHub** owns engineering requirements/code/issues; **Eraser** owns editable architecture diagrams; **Google Docs** owns students' draft submission documents. Links are maintained manually, not auto-synchronized.
- Update cross-app diagrams and report references only after human/supervisor review. Never paste unverified research results or automatically write complete thesis chapters.

## Documentation verification and academic safety
- Distinguish **Proposed**, **Approved**, **Implemented**, and **Verified**; do not use these words interchangeably.
- Do not make up file paths, model results, API response schemas, test results, supervisor decisions or current issue status.
- Confirm ownership and access before GitHub mutations; @SOKRY2025 may lack repository permission.
- Keep user data/IDs, API keys, secrets and protected OCR sample files out of Git.
- If a document conflicts with confirmed code or supervisor instructions, report the conflict and obtain student decision before changing the source of truth.

## MCP/CLI handoff
A connected GitHub MCP agent can read the repository and issues, work through student-owned tasks within university policy, open review PRs, and summarize blockers. It cannot assume it can create GitHub Projects boards unless its tool capabilities explicitly include that action.
The repository script `project-management/setup-project.ps1` can import issues to a GitHub Projects board when run from PowerShell after `gh auth refresh -s project`. Review that script before running and check the actual CLI version.
See `docs/PROJECT_MANAGEMENT.md`, `docs/BACKEND_WORKSTREAMS.md`, and `project-management/README.md`.
