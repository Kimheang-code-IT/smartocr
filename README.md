# SmartOCR — Group 11

**Thesis:** Design and Development of an AI-Powered Multilingual Document Processing and Management System Using Optical Character Recognition (OCR)

**University:** ACLEDA University of Business (AUB), Faculty of Science and Technology

## Team (3 students)
- **Moeng Kimheang** — frontend, **all API routes and security**, OCR inference and DevOps — @Kimheang-code-IT
- **Un Vongvechika** — PostgreSQL, migrations, backend services, repositories and workers — @Ladychka
- **Seab Sokry** — SRS/SDD, thesis research documentation, testing evidence and academic deliverables — @SOKRY2025 (verify access)

All members own their contributions and participate in research, testing and defense.

## Academic schedule (20 weeks)
1. Weeks 1–2 — Team formation and FST-01 topic proposal
2. Weeks 3–5 — Proposal, benchmarking, defense
3. Weeks 6–8 — SRS, system architecture, ERD, UML, Figma SDD
4. Weeks 9–16 — Implementation (Week 11: >=60% core prototype review)
5. Weeks 17–18 — Unit, integration, security, UAT/SUS and OCR evaluations
6. Weeks 17–19 — Thesis report and revision
7. Week 20 — Final defense and deliverables

**Academic AI policy:** AI may assist with debugging and grammar, but may not generate the thesis or entire software system. All contributors must understand and explain their work. Refer to the official AUB/FST policy.

## Planned stack
Next.js, TypeScript, Tailwind CSS, shadcn/ui, FastAPI, Python, PostgreSQL, dots.mOCR, vLLM, Vast.ai, Cloudflare R2, OIDC/RBAC, API keys, Docker Compose, GitHub Actions, Nginx, Hostinger VPS.

## Repository structure (created 2026-12-02, PR to develop pending)

```text
frontend/    # Next.js 16 app — implemented demo (mock adapter, no real secrets)
backend/     # FastAPI Modular Monolith — directories + module plan only, NOT implemented
infrastructure/  # Docker/Nginx/scripts — planned five-container layout, no configs yet
docs/        # 26 structured guides (architecture, thesis, security, devops)
project-management/  # GitHub Projects import script and guide
```

## Frontend quick start (implemented demo)

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

Architecture and deferred backend contracts: [frontend/SMARTOCR_HANDOFF.md](frontend/SMARTOCR_HANDOFF.md). Demo login: `demo@smartocr.local` / any password with 8+ characters. The demo runs entirely on the typed mock adapter — no backend, OCR model or storage is connected yet; see [backend/README.md](backend/README.md) for the planned module boundaries and [docs/07-agent/CURRENT_STATE.md](docs/07-agent/CURRENT_STATE.md) for verified status.

## Git workflow
`main` (release), `staging` (QA), `develop` (integration), `feature/*` (implementation). Use pull requests and peer review; avoid direct commits to `main` after bootstrap.

## Documentation — start here
- [Complete documentation index](docs/README.md) — eight organized sections
- [AGENTS.md](AGENTS.md) — rules for MCP/coding agent sessions and academic restrictions
- [Current verified status](docs/07-agent/CURRENT_STATE.md) — check what is actually implemented
- [Requirements](docs/01-project/REQUIREMENTS.md) · [Architecture](docs/02-architecture/SYSTEM_ARCHITECTURE.md) · [API contracts](docs/02-architecture/API_DESIGN.md)
- [Team roles](docs/01-project/TEAM_ROLES.md) · [Backend issues](docs/BACKEND_WORKSTREAMS.md) · [Thesis guide](docs/08-thesis/THESIS_GUIDELINES.md)
- [Contributing](CONTRIBUTING.md) · [GitHub Projects setup](project-management/README.md)

**Important:** Documentation contains proposed design specifications. The application, model performance, deployment, testing and GitHub Projects board must be verified separately; no implementation is claimed by these documents.

## Project management
Use GitHub Issues for phase tasks and checklists. Tasks have an owner, week, deliverable and acceptance criteria. Supervisor review and weekly logbooks are mandatory. Invite supervisor once assigned. Create GitHub Projects table, board, and roadmap views via the Projects UI or GitHub CLI when available.

## Privacy
Do not commit student IDs, personal phone numbers, personal email addresses, raw private documents, secrets or protected research datasets to this repository.
