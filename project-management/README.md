# SmartOCR — GitHub Projects setup and maintenance

This project already contains the academic and backend issues; the importer adds **open** issues and open pull requests to a single GitHub Projects (V2) board.

**Verified setup (2026-12-02):** project **#6 — SmartOCR — Group 11 Thesis Management** (private, `https://github.com/users/Kimheang-code-IT/projects/6`), linked to `Kimheang-code-IT/smartocr`, with all ten custom fields created and open issues imported by `project-management/setup-project.ps1`.

## Prerequisites
1. Windows PowerShell 5.1 or later (script is `#Requires -Version 5.1` compatible; tested with PowerShell 5.1 and gh 2.101.0).
2. [GitHub CLI](https://cli.github.com/) on Windows: `winget install --id GitHub.cli -e`.
3. Run once: `gh auth login` (authenticate as **Kimheang-code-IT** or another admin).
4. Grant Projects access to the token: `gh auth refresh -s read:project,project -h github.com`.
   - `read:project` is required to read the project; `project` is required to create fields and add items.
   - The device-flow one-time code must be entered on <https://github.com/login/device> while the CLI keeps polling; if the CLI window is closed before redemption, restart the command and use the new code.
5. Project admin rights on the owner account (`Kimheang-code-IT`).

## Run
```powershell
gh --version
gh auth status
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-project.ps1 -DryRun   # preview only
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-project.ps1           # apply
```
`-DryRun` and `-WhatIf` print the planned actions without changing anything.

## What the script does (idempotent, safe to rerun)
- Finds an existing project titled **SmartOCR — Group 11 Thesis Management** (exact match, then tolerant `SmartOCR` + `Group 11` fallback) and reuses it; creates it only when missing.
- Updates the description/visibility **only when they differ** from the intended values.
- Links `Kimheang-code-IT/smartocr` to the project.
- Creates only **missing** fields (Phase, Priority, Workstream, Week, Suggested Owner, Risk, Supervisor Review, Start Date, Due Date, Estimated Hours). Existing fields, types and options are never overwritten.
- Ensures the built-in **Status** field has the options `Backlog, Ready, In Progress, In Review, Testing, Done, Blocked` via GraphQL, preserving existing options and colors (the CLI alone cannot edit built-in fields).
- Imports **open** issues whose titles start with `[P1]…[P7]` or `[BACKEND]`, and adds **open** pull requests with Status `In Review`. Items already in the project are skipped, so manually edited field values, comments and assignments are preserved.
- On first import only, fills Phase, Week (`W01`…`W20`), Suggested Owner (from the issue's `Suggested role:`/`Lead:` metadata) and Workstream suggestions.
- Merged pull requests are **not** added by the script and are never marked Done automatically.

Exit codes: `0` success; `2` gh missing; `3` authentication/Projects scope missing; `4` GitHub API failure. Transient network/rate-limit errors are retried twice.

## Finish in the GitHub Projects interface
Views cannot be created or configured through the public GitHub API; create them once manually at <https://github.com/users/Kimheang-code-IT/projects/6>:

| View | Layout | Configuration |
|---|---|---|
| All Tasks | Table | All items; columns: Status, Phase, Week, Priority, Assignees, Due Date |
| Sprint Board | Board | Group by **Status** |
| 20-Week Roadmap | Roadmap | Date fields: **Start Date** → **Due Date** (enter real calendar dates once known) |
| Frontend | Table | Filter: `Workstream:Frontend` |
| Backend | Table | Filter: `Workstream:Backend` |
| Database | Table | Filter: `Workstream:Database` |
| OCR & AI | Table | Filter: `Workstream:OCR & AI` |
| Security | Table | Filter: `Workstream:Security` |
| Testing & QA | Table | Filter: `Workstream:Testing & QA` |
| Thesis | Table | Filter: `Workstream:Thesis & Documentation` |
| Supervisor Review | Table | Filter: `Supervisor Review:Pending` or `Changes Requested` |

Rename the default views instead of leaving `View 1`/`View 2`; each member can save personal filters.

### Automation (native workflows, UI only)
Projects workflows are configured in the UI (**⋯ → Workflows**), not via the API:
- **Item added to project** → set Status `Backlog`.
- **Pull request opened** → set Status `In Review`.
- **Pull request merged** → set Status `Done` only if the whole feature is complete; otherwise `Testing`.
- **Issue closed** → set Status `Done`; **issue reopened** → set Status `Ready`.

A GitHub Actions workaround would need a stored PAT with `project` scope; it is intentionally avoided to keep the least-privilege token policy.

## Verify
```powershell
gh project list --owner Kimheang-code-IT --format json
gh project view 6 --owner Kimheang-code-IT --format json
gh project field-list 6 --owner Kimheang-code-IT --format json
gh project item-list 6 --owner Kimheang-code-IT --limit 300 --format json
```
Check that: exactly one SmartOCR project exists, the repository is linked, item count matches the open eligible issues, and no item appears twice.

## Troubleshooting
- `missing required scopes [read:project]` → run `gh auth refresh -s read:project,project -h github.com`, complete the browser step, rerun the script.
- The CLI never finishes after browser authorization → another `gh auth refresh` may still be running; close all of them and restart one, then use its current code.
- GraphQL single-select errors → the script edits items with field/option IDs; update GitHub CLI if older than 2.40.
- A partially added item (script interrupted mid-import) can be completed by rerunning the script after fixing the failure, or by setting its fields manually; the script never re-edits existing items.
- Do not delete the project to "reset" state; reruns are safe.

## Remaining manual actions
- Create the views above and configure the native workflows.
- Grant **project access** (not just repository access) to `@Ladychka` and `@SOKRY2025`: project page → **⋯ → Settings → Access**.
- Assign real GitHub issue assignees once each member confirms the work (the script only fills the `Suggested Owner` suggestion field).
- Enter real calendar dates for Start/Due Date.
- Invite the university supervisor to the private repository **and** the project.

**No personal contact details, student IDs, secrets or tokens are stored in this repository or the project.**
