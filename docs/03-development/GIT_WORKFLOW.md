# SmartOCR — Git Workflow and Pull Request Rules

**Status:** Team convention; configure branch protection in GitHub settings
**Owner:** Moeng Kimheang

## Branches
- `main`: reviewed release baseline.
- `staging`: integration QA before release.
- `develop`: active integration and documentation.
- `feature/<issue>-<slug>`: individual task branch.
- `fix/<issue>-<slug>`: scoped defect fix.

## Workflow
1. Fetch and inspect `git status`; do not overwrite local modifications.
2. Choose assigned issue and check dependencies/acceptance criteria.
3. Branch from up-to-date `develop`.
4. Make scoped student-authored changes and add relevant tests/documentation.
5. Open PR to `develop`; link issue with tests and screenshots/logs as appropriate.
6. Review security/data changes with Kimheang; schema/service changes with Vongvechika; SDD/requirements with Sokry.
7. Promote reviewed integration to `staging`, then reviewed release to `main`.

## Example commands
```bash
git fetch origin
git switch develop
git pull --ff-only origin develop
git switch -c feature/51-oidc-review
git status
```

## Pull request checklist
- Link exact issue and explain purpose, impact and limitations.
- State testing actually executed; list failing/not-run tests.
- Assess auth and tenant isolation, secret exposure, DB migrations.
- Include rollback or upgrade plan for breaking changes.
- Require relevant teammate review; do not self-approve high-risk changes.
- Retain clear individual commit history for academic defense.

## GitHub settings to verify
Private repo; collaborators and project access; protect `main`; enable required checks/reviews when CI is real; avoid force pushes. These settings are **not confirmed as configured**.

[Contributor rules](../../CONTRIBUTING.md) · [Agent handoff](../07-agent/AGENT_HANDOFF.md)
