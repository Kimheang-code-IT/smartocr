# Evidence — 2026-12-03 — A01 baseline state re-verification

**Record:** EV-A01-01
**Supports:** `backend/A01-backend-audit-2026-12-03.md` §2–§3
**Owner:** Un Vongvechika (@Ladychka)
**Why this file exists:** A01's findings are file and Git observations. This record keeps the exact commands, observed output and limits of the run that can be re-executed, separate from the audit narrative.

---

## 1. Environment

| Item | Value |
|---|---|
| Date | 2026-12-03 |
| OS | Windows (`win32`) |
| Shell | PowerShell 5.1.26100.10068 |
| Git | 2.49.0.windows.1 |
| Working directory | `E:\Thesis\SmartOCR\smartocr` |
| Tree state | `main@c8487f5`; untracked `Appendix/` and `docs/09-implementation/` |
| Node available | v22.18.0 |
| Python available | 3.13.5 |

Node/Python presence is recorded only to show an interpreter exists. It is **not** an agreed project runtime and does not clear `B-06`.

---

## 2. Commands and observed results

| # | Command | Observed output | What it establishes | Exit |
|---|---|---|---|---|
| 1 | `git rev-parse --show-toplevel` | `E:/Thesis/SmartOCR/smartocr` | correct repository root | 0 |
| 2 | `git remote -v` | `origin  https://github.com/Kimheang-code-IT/smartocr` (fetch, push) | expected private remote | 0 |
| 3 | `git branch --show-current` | `main` | audited branch | 0 |
| 4 | `git status --short` | `?? Appendix/` / `?? docs/09-implementation/` | no tracked modifications; personal records untracked | 0 |
| 5 | `git log -3 --oneline` | `c8487f5`, `8f2412a`, `29756fa` | HEAD unchanged since A01 | 0 |
| 6 | `git hash-object AGENTS.md` | `ebe9e5a33da89fb9b7a168031f9278e0e0348fa9` | shared rules file byte-identical to commit | 0 |
| 7 | `git rev-parse HEAD:AGENTS.md` | (same hash, compared in the verification run) | file not modified by this work | 0 |
| 8 | `git fetch origin --prune` | no new refs | remote state current at time of check | 0 |
| 9 | `git rev-list --left-right --count origin/develop...main` | `0  5` | `develop` has 0 unique commits, `main` is 5 ahead | 0 |
| 10 | `git ls-tree --name-only origin/develop` (matched for `frontend`) | no match | `frontend/` absent from `develop` | 0 |
| 11 | `Get-ChildItem backend -Recurse -File` | 16 files | backend inventory | 0 |
| 12 | same, filtered `Name -ne 'README.md'` | 0 | **no backend source file exists** | 0 |
| 13 | `Test-Path backend\alembic.ini` / `pyproject.toml` / `requirements.txt` | `False` / `False` / `False` | no migration config, no dependency manifest | 0 |
| 14 | recursive `*compose*.yml` | 0 files | no Compose deployment artifact | 0 |
| 15 | `Get-ChildItem .github -Recurse -File` | `pull_request_template.md`, `ISSUE_TEMPLATE\task.md` | **no CI workflow** | 0 |
| 16 | `Get-ChildItem docs -Recurse -File` | 41 | 33 shared docs + 8 personal records created by A01/A02 | 0 |
| 17 | `GET https://api.github.com/repos/Kimheang-code-IT/smartocr/issues/49` (no credentials) | HTTP **404** | private repository is not readable anonymously; issue text stays `UNVERIFIED` | non-2xx |
| 18 | `gh --version` | command not found | no GitHub CLI | 1 |

## 3. Interpretation limits

- Items 1–16 are reproducible facts about **files and refs**, not about running software.
- Item 17 is evidence of *inaccessibility*, not evidence that issue #49 is missing. The repository is private; a 404 is the expected anonymous response.
- No test was executed and no runtime behaviour was observed. This file must not be cited as verification of any feature.
- The Eraser ERD was not fetched (login-protected); field-level schema claims remain unverified (`B-03`).

## 4. Reproduce

```powershell
Set-Location -LiteralPath 'E:\Thesis\SmartOCR\smartocr'
git rev-parse --show-toplevel
git remote -v
git branch --show-current
git status --short
git log -3 --oneline
git hash-object AGENTS.md
git rev-parse HEAD:AGENTS.md
git fetch origin --prune
git rev-list --left-right --count origin/develop...main
git ls-tree --name-only origin/develop
(Get-ChildItem backend -Recurse -File).Count
(Get-ChildItem backend -Recurse -File | Where-Object Name -ne 'README.md').Count
Get-ChildItem .github -Recurse -File
```
