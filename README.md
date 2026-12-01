# SmartOCR — Group 11

**Thesis:** Design and Development of an AI-Powered Multilingual Document Processing and Management System Using Optical Character Recognition (OCR)

**University:** ACLEDA University of Business (AUB), Faculty of Science and Technology

## Team (3 students)
- **Moeng Kimheang** — Frontend (Next.js, TypeScript, UI/UX), all REST API endpoints and API security (OAuth/OIDC, RBAC enforcement, API keys, rate limiting), OCR inference and DevOps (Docker, CI/CD, GPU/VPS deployment) — GitHub: @Kimheang-code-IT
- **Un Vongvechika** — Backend core services (Python, PostgreSQL, SQLAlchemy, Alembic, business logic, persistence, asynchronous workers, data processing) / supports API integration — GitHub: @Ladychka (pending invitation; verify account identity)
- **Seab Sokry** — Documentation (research coordination, SRS/SDD, thesis report, testing evidence, defense materials) — GitHub: @SOKRY2025 (pending invitation; verify account identity)

These are **team-confirmed responsibilities** (updated 2026-12-01, with all API development and security owned by Kimheang), replacing the earlier suggested FST role mapping. Responsibility for OCR experiments, testing and research is shared where appropriate. All members contribute to research, evaluation, testing, thesis writing, and defense.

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

## Git workflow
`main` (release), `staging` (QA), `develop` (integration), `feature/*` (implementation). Use pull requests and peer review; avoid direct commits to `main` after bootstrap.

## Project management
Use GitHub Issues for phase tasks and checklists. Tasks have an owner, week, deliverable and acceptance criteria. Supervisor review and weekly logbooks are mandatory. Invite supervisor once assigned. Create GitHub Projects table, board, and roadmap views via the Projects UI or GitHub CLI when available.

## Privacy
Do not commit student IDs, personal phone numbers, personal email addresses, raw private documents, secrets or protected research datasets to this repository.
