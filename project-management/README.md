# SmartOCR — One-command GitHub Projects setup

This repository already contains **57 issues** created: 7 university phase trackers, 40 original detailed tasks (one duplicate is now closed), and 10 backend workstreams. The importer adds **56 open issues** by default.

## Before starting
1. Install [GitHub CLI](https://cli.github.com/) on Windows.
2. Open **Windows PowerShell**.
3. Run `gh auth login` and authenticate as **Kimheang-code-IT**.
4. Run `gh auth refresh -s project` to grant GitHub Projects permission.
5. Download `project-management/setup-project.ps1` from the `develop` branch or clone the repo.

## Run
From the folder containing the downloaded script:

```powershell
gh --version
gh auth status
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-project.ps1
```

If using PowerShell 7 (pwsh), run:

```powershell
pwsh -NoProfile -File .\setup-project.ps1
```

Use the `-File` option with the **actual location** of your script if running from another directory.

## What is automated
- Find or create the **private** user-owned GitHub Project titled **SmartOCR — Group 11 Thesis Management**.
- Link the existing **Kimheang-code-IT/smartocr** repository.
- Create missing custom fields (Phase, Priority, Week, Workstream, Suggested Owner, Risk, Supervisor Review, Start Date, Due Date and Estimated Hours).
- Import the existing **open** academic and backend issues, preserving previous project field edits on reruns, and populate initial phase/week/owner/workstream suggestions.
- Reuse existing project and project items on subsequent runs.

## Finish in the GitHub Projects interface
1. Create or rename project views: **All Tasks** (table), **Sprint Board** (board grouped by Status), **20-Week Roadmap** (roadmap based on Start Date / Due Date), **Research**, **Frontend**, **Backend**, **OCR**, **Testing**, **Thesis**.
2. Set and review status options: Backlog, Ready, In Progress, In Review, Testing, Done and Blocked (as supported by the project).
3. **Ladychka** currently has repository write permission and can be added to project access; **SOKRY2025** still needs repository access. Grant project access separately and assign Sokry's tasks when eligible.
4. Add the assigned university supervisor to both the private repository and project.
5. Enter the real calendar dates (the AUB manual gives *relative weeks*, not exact dates).
6. Review academic instructions: six chapters and IEEE references appear in the FST manual, while five chapters/APA appear in the general thesis orientation; obtain supervisor clarification.

## Verify
```powershell
gh project list --owner Kimheang-code-IT
gh project field-list PROJECT_NUMBER --owner Kimheang-code-IT
gh project item-list PROJECT_NUMBER --owner Kimheang-code-IT --limit 100
gh project view PROJECT_NUMBER --owner Kimheang-code-IT --web
```

Replace `PROJECT_NUMBER` with the number printed by the setup script.

See `AGENTS.md`, `docs/SMARTOCR_REQUIREMENTS.md`, and `docs/BACKEND_WORKSTREAMS.md` on `develop` for an MCP coding-agent handoff. The script must be run on your PC with GitHub CLI and Projects permission; the connected GitHub app cannot directly create Projects boards. Verify behavior and command compatibility with your installed GitHub CLI.

**No personal contact details or student IDs should be stored in the repository or project.** The script does not alter teammate invitation status and does not grant GitHub access automatically.
