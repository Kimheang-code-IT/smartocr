# SmartOCR — Coding-Agent Work Protocol

**Status:** Active guidance for human-supervised, university-compliant agent use
**Owner:** Moeng Kimheang

## Before an agent session
1. Confirm the user-authorized repository and branch; do not modify external or unrelated repositories.
2. Read `/AGENTS.md`, this file, [current state](CURRENT_STATE.md), [requirements](../01-project/REQUIREMENTS.md), [architecture](../02-architecture/SYSTEM_ARCHITECTURE.md), and the target GitHub issue.
3. Check current Git status, outstanding PRs, existing commits, teammates' changes and relevant tests.
4. Verify owner, academic week, scope, dependencies, acceptance criteria and what assistance is permitted under the FST AI policy.

## Work behavior
- **Permitted under stated FST policy:** explanation, design review, code diagnostics/debugging, grammar corrections and planning/support to students.
- **Not permitted:** autonomously generating the complete thesis or complete software system; pretending agent-generated work is student-authored.
- Avoid making disruptive changes, merges, releases, new public endpoints or security rule changes without human permission and review.
- When a bug is reported: reproduce safely, identify cause, propose smallest fix, specify testing/edge cases, then let student author and verify permitted changes.
- Prefer scoped issue-level context; do not load every document or issue into context unless necessary.
- Respect role split: Kimheang API/security/frontend/DevOps; Vongvechika database/services/workers; Sokry documentation.

## Agent output contract
At end of each session report:
```text
Issue / branch:
Goal and observed state:
Files actually read:
Actions performed (or proposed only):
Tests executed and exact results:
Known risks / blockers:
Documentation or issue links:
Next student-owned steps:
```

## Agent decision rules
Approved requirements outrank informal ideas. Preserve original source content; label assumptions and proposals. Validate actual code rather than asserting architecture is implemented. Keep evidence links and never invent GitHub board creation, successful tests or collaborator invitations.

[Agent handoff](AGENT_HANDOFF.md) · [MCP handoff baseline](../MCP_AGENT_HANDOFF.md) · [Academic requirements](../08-thesis/THESIS_GUIDELINES.md)

## Cross-app verification (Google Docs, Eraser, GitHub)
If the task concerns academic documents, read [Google Docs register](../08-thesis/GOOGLE_DOCS_REGISTER.md). If it concerns diagrams, read [Eraser register](../02-architecture/ERASER_DIAGRAMS.md). Check current GitHub code/PR and the live connected artifact before advising edits. Sync is **manual via reviewed documents and PRs**, not automatic.
