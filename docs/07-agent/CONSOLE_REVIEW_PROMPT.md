# SmartOCR — Reusable repository review prompt

Use with OpenCode, Codex or other coding assistants only within [AGENTS.md](../../AGENTS.md) and supervisor-approved AI use. This is a review/debugging prompt, not authorization to generate the full thesis or software.

Act as a technical reviewer. Inspect the current branch, README, AGENTS.md, documentation index, canonical FR-01–FR-13, architecture/API/database/security/OCR specs, frontend handoff and actual source, backend/infrastructure and existing issues/PRs. Read the [completion plan](../01-project/CONSOLE_COMPLETION_PLAN.md), [UI proposal](../03-development/CONSOLE_UI_SPEC.md), [integration checklist](../02-architecture/CONSOLE_INTEGRATION_REVIEW.md) and [acceptance plan](../06-testing/CONSOLE_ACCEPTANCE.md).

Goal: evolve the existing frontend into an original OpenCode-inspired SmartOCR console with a complete OCR workspace, documents, usage, logs, API, models and settings. Members are proposed; billing and assistant scope require approval. Preserve existing routes and centralized mock/HTTP contracts. Review five-container architecture, private storage, real inference, security, database and deployment gaps. Verify current official technical compatibility before recommending dependencies. Do not fabricate results.

Return:
1. Verified branch/commit and implementation inventory, distinguishing mock from real.
2. Reusable components, route mapping and UX gaps.
3. FR traceability matrix with evidence and missing requirements.
4. API/database/worker/storage/inference/security gaps and unresolved decisions.
5. Prioritized student-owned work plan with dependencies, existing issue IDs, acceptance criteria and review gates.
6. Test plan, commands and actual results only when executed.
7. Risks, academic constraints and handoff.

Do not modify code, create branches, commit or open PRs during the initial review. Students implement and explain their work. Ask supervisor before any AI coding beyond permitted debugging/grammar. Do not write thesis chapters or invent approvals. Follow develop/staging/main workflow for later authorized changes.
