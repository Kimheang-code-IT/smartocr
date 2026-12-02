# Contributing to SmartOCR

SmartOCR is a private three-student university thesis. Every contribution must be personally understood, reviewed and attributable.

## Team ownership
- **Kimheang (@Kimheang-code-IT):** frontend, all API routes and security, model inference, DevOps.
- **Vongvechika (@Ladychka):** PostgreSQL/migrations, services, repositories, workers and data storage.
- **Sokry (@SOKRY2025):** student-authored academic documentation and evidence; verify repository access before assigning issues.

## Before starting
1. Read [AGENTS.md](AGENTS.md), [documentation index](docs/README.md), [team roles](docs/01-project/TEAM_ROLES.md) and your [GitHub issue](https://github.com/Kimheang-code-IT/smartocr/issues).
2. Confirm work fits the approved university scope and your responsibilities.
3. Confirm base branch and preserve others' uncommitted work.

## Contributions
- Branch from `develop` using `feature/<issue-number>-short-description`.
- Use small, clear, student-authored commits, tests and docs.
- Open a PR to `develop` and link the issue. Explain expected behavior, negative paths, authorization, tests, risks, screenshots and migrations where relevant.
- Do not merge work without appropriate teammate review, and do not force-push to shared release branches.

## Documentation quality
Write concise Markdown with relative links, a document status (Draft/Approved/Implemented/Verified), an owner and evidence. A design proposal isn't evidence of code. Use [CURRENT_STATE](docs/07-agent/CURRENT_STATE.md) for confirmed facts.

## Academic integrity
FST prohibits AI-generated complete theses or complete software systems; use AI only for approved debugging, grammar and limited permitted learning. Do not submit generated material as original student authorship. Each member must explain their own work and sources.

## Security and privacy
Never commit secrets, student ID/phone/email details, backups, raw private document samples or unconsented personal data.

[Git process](docs/03-development/GIT_WORKFLOW.md) · [Testing](docs/06-testing/TEST_STRATEGY.md)
