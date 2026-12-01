# SmartOCR (Group 11) — Project Management

## Academic schedule
- Phase 1 (W1–2): Team formation, eligibility, FST-01, approval
- Phase 2 (W3–5): 8–15 page proposal, >=3 comparisons, WBS/Gantt, defense (15 minutes + 10 minutes Q&A)
- Phase 3 (W6–8): FR/NFR, SDD, UML, database 3NF/ERD, Figma
- Phase 4 (W9–16): Software; **Week 11 supervisor checkpoint: >=60% core features working**
- Phase 5 (W17–18): Unit, integration, OWASP, 8–10 UAT users, SUS, bug matrix
- Phase 6 (W17–19): Thesis chapters, both abstracts, references, <20% similarity
- Phase 7 (W20): Final defense and deliverables

## Team roles (confirmed 2026-12-01)
| Member | Primary responsibility | GitHub account |
|---|---|---|
| Moeng Kimheang | Frontend, all API endpoints, API authentication/security, OCR inference and DevOps | @Kimheang-code-IT |
| Un Vongvechika | PostgreSQL, ORM/migrations, backend service/repository logic, document processing workers and persistence; supports API integration | @Ladychka (identity/invitation pending) |
| Seab Sokry | Documentation (proposal, SRS/SDD, thesis chapters, research logbook, QA records, final submission) | @SOKRY2025 (identity/invitation pending) |

All three also contribute to research, evaluation, technical reviews, documentation and final defense. Seab Sokry is responsible for coordinating documents, not writing other members' contributions without review. Do not publish student phone numbers, private email addresses or student IDs.

## Backend/API responsibility boundary
- **Kimheang owns all HTTP API routes and contracts**, OpenAPI/Swagger, OAuth/OIDC session integration, RBAC checks, API keys, rate limits, account quotas, request validation, secure upload entry points, API integration/security tests and public developer API.
- **Vongvechika owns database and service internals:** schema and migrations, repositories, transactions, business rules, background jobs, storage service and structured-field processing. Internal code must still follow secure programming and data-isolation requirements; Kimheang reviews cross-cutting security.
- **Sokry owns documentation coordination**, including student-authored API guides, SRS/SDD, test evidence, research notes and thesis deliverables.
- Joint or cross-layer tasks must split the API/security component (Kimheang) from the persistence/business logic component (Vongvechika).

## Weekly routine
1. Monday: 20-minute sprint planning; select issues, record owners and acceptance tests.
2. During week: commit to `feature/*`, request pull review before integration, update issues.
3. Friday: demonstration, blockers, supervisor logbook, review OCR research data.
4. Every milestone: publish deliverable evidence, verify supervisor sign-off.

## GitHub Issues / Projects
- Phase tracking: #1–#7
- Original detailed backlog: #8–#47 (issue #28 closed as duplicate of #27)
- Backend workstreams: #49–#58 (85 checklisted technical tasks across ten module issues)
- Current active planning issues: 56; there is an open documentation PR #48 (not an issue in active task tracking).
- MCP agent handoff: `AGENTS.md` and `docs/SMARTOCR_REQUIREMENTS.md` and `docs/BACKEND_WORKSTREAMS.md` on `develop`
- Suggested fields: Phase, Week, Priority, Status, Assignee, Start, Due, Risk, Supervisor Review.
- Workflow: Backlog → Ready → In Progress → Review → Testing → Done (Blocked optional).
- Views: Table, Kanban Board, Roadmap, Research, OCR, Backend, Frontend, Testing, Thesis, Supervisor Review.
- GitHub Projects board and custom fields still need setup separately. Repository issues and active GitHub assignments are created, but **a Projects board has not been verified as created**. Run `project-management/setup-project.ps1` using GitHub CLI with `project` scope.
- @Ladychka has repository write access; @SOKRY2025 has no confirmed access, so documentation issues remain unassigned to that GitHub account. Project access is managed separately.

## Branch and review policy
- `feature/*`: feature development, reviewed into `develop`.
- `develop`: integration, reviewed into `staging`.
- `staging`: quality checks, reviewed into `main` for releases.
- No direct pushes to main after setup. Require review and green tests when branch rules are available.

## Research requirements
Use approved/consented documents, hold out the test dataset, compare Khmer and English recognition separately, track CER/WER, extraction F1, latency, error rates and resource cost.

## Academic integrity
AUB/FST permits AI for debugging and grammar assistance, prohibits full thesis or full system generation, and expects all members to explain their code during defense. Follow university rules and supervisor instructions.

## Sources and unresolved decisions
Adapted from AUB FST-01, the FST Operating Manual, and Bachelor Thesis Orientation (2026-11-17). The orientation shows a five-chapter format/APA; the FST Operating Manual shows six chapters and cites IEEE assessment: obtain supervisor ruling before final formatting. Confirm exact start date, chapter structure, referencing style, and which features form the 60% Week 11 checkpoint.
