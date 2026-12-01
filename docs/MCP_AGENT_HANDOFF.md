# SmartOCR — Agent Session Handoff (GitHub MCP)

Use this as a **planning/debugging session starter** when an authorized agent can access `Kimheang-code-IT/smartocr`.

## Goal
Help the three-student SmartOCR team track and review the university thesis work without generating a complete thesis or entire software system, which is prohibited by FST.

## Steps for the agent
1. Confirm that you have access to the **private** repository, then inspect `main`, `develop`, the active pull request(s), current project issues and collaborators.
2. Read `AGENTS.md` (from `develop` until its PR merges), `docs/SMARTOCR_REQUIREMENTS.md`, `docs/BACKEND_WORKSTREAMS.md`, and `docs/PROJECT_MANAGEMENT.md`.
3. Read issues #1–#7 for academic phases, #8–#47 for early backlog (exclude closed duplicate #28), and #49–#58 for the 85-checklist backend workstreams. Do **not** create duplicate tasks.
4. Identify the member owner and current milestone before discussing changes:
   - Moeng Kimheang (@Kimheang-code-IT): frontend, **all REST APIs/security**, OCR inference and DevOps.
   - Un Vongvechika (@Ladychka): database, migrations, service/repository and background worker implementation.
   - Seab Sokry (@SOKRY2025): documentation coordination and academic evidence; verify repository/Project membership before assignment.
5. Perform a **read-only progress audit first**: list completed/open/blocked issues, unreviewed PRs, missing evidence, important security gaps, upcoming weeks and dependencies. Preserve all developer modifications.
6. For each task, explain expected behavior, test cases, risks, and clear acceptance criteria. Only help with debugging, grammar, and permitted learning support according to university AI policy. If asked to produce whole-system code or thesis chapters, explain the restriction and support the students in completing their own work.
7. Link every recommendation to a GitHub issue and provide concise individual action lists. Do not claim an issue is implemented until tests and evidence support it.
8. Confirm whether the actual GitHub Projects board exists and which project actions the connection supports. If unavailable, explain how to use `project-management/setup-project.ps1` with the student's own authenticated GitHub CLI.
9. Never commit credentials, personal student details, or private/unconsented research documents. Respect existing branches and use pull requests for student review.

## First-turn output expected from an agent
- Repository state and access
- Verified progress by academic phase (P1–P7)
- Verified progress by backend workstream (BE-01–BE-10)
- Separate actionable items for Kimheang, Vongvechika, Sokry
- Security/API risks and their owner
- Next 1-week sprint plan with realistic student capacity
- Blockers needing supervisor decisions
- Exact GitHub issue/PR links
- Any operations actually performed versus those still proposed

## Academic milestones
AUB/FST 20 weeks total; Week 11 supervisor demo requires >=60% of agreed core functionality; Weeks 17–18 formal testing; Week 20 final defense. Verify the exact start/end calendar dates and supervisor-specific citation/chapter requirements instead of assuming them.
