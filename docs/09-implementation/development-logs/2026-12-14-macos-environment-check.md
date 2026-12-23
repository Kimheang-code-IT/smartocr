# Development Log — 2026-12-14 — Session start on a new macOS workspace

**Owner:** Un Vongvechika (@Ladychka)
**Session type:** Start-of-session initialization and environment verification (read-only on code; documentation only)
**AI assistance:** Claude Code (Claude Opus 5.5) ran the read-only checks and wrote this log and the register rows. No source, test, schema or migration file was changed.
**Branch:** `feature/49-backend-foundation`, `HEAD` = `ddd60e3`

## 1. Instruction files

| Check | Result |
|---|---|
| Outer `AGENTS.md` (merged personal policy, rev. 2026-12-08) and `CLAUDE.md` | Loaded |
| Live shared `smartocr/AGENTS.md` | 7,969 bytes, mtime 2026-12-03 13:07, SHA-256 `1ef5268b…cbcda1b2`. **Equals the merge snapshot, so no drift.** Not modified |
| `plans/` V2.0 package | Still absent (`B-12` unchanged); the single-file `SmartOCR_Vongvechika_Implementation_Plan_V2.md` is present and remains the planning reference |

## 2. Repository verification (read-only)

| Check | Result |
|---|---|
| Workspace path | **`/Users/macbook/Downloads/SmartOCR`** (macOS 15 / Darwin 24.1.0), not `E:\Thesis\SmartOCR` as the policy files state |
| Repository root | `/Users/macbook/Downloads/SmartOCR/smartocr` |
| Remote | `origin https://github.com/Kimheang-code-IT/smartocr` (expected) |
| Branch | `feature/49-backend-foundation` |
| Upstream | `origin/feature/49-backend-foundation` = `98a034e`; local is **ahead 1** (`ddd60e3`, the 2026-12-10 follow-up record, not pushed) |
| `git fetch origin` | exit 0, **no new refs**. `origin/develop` = `ac7460c`, `origin/main` = `c8487f5`; `develop...main` still `0 5`, so `B-02` is unchanged |
| GitHub CLI | `gh` absent, so `B-01` is unchanged |
| Kimheang's reply | None recorded in handoff §0.1 and no teammate commits on the remote. `B-04`/`B-05`/`B-06`/`R-08` remain open |

## 3. Finding: line-ending artifact after the Windows→macOS move

`git status --short` reports **217 modified tracked files** (team docs, READMEs, `AGENTS.md`, `.env.example`, …) plus the known untracked `frontend/.smoke.log`.

| Probe | Result |
|---|---|
| `git diff --stat` | 217 files, 36,236 insertions and 36,236 deletions (every line replaced) |
| `git diff --ignore-cr-at-eol --stat` (with `core.fileMode=false`) | **empty** |
| `git -c core.autocrlf=true status --short` | only `?? frontend/.smoke.log` |
| `core.autocrlf` on this Mac (repo and global) | unset |

**Confirmed cause:** the working-tree copies of those files have CRLF line endings (written by a Windows checkout with `core.autocrlf=true`), while the committed blobs are LF. On this Mac, `autocrlf` is unset, so git reports every CRLF line as changed. **No content change and no lost or foreign work.** Files created by this workstream after the move (e.g. the traceability registers) are already LF in both the blob and the working tree.

**Action taken:** no file was renormalized, checked out or reset, and `core.autocrlf` was not set. A local `core.autocrlf` setting is recommended to the owner (see §6).

**Side effect observed:** running `git -c core.autocrlf=true status` (and then `git update-index --really-refresh`) refreshed the index stat cache. Since then, plain `git status` lists the 217 files as unmodified, although their working-tree content is still CRLF. The index cache was the only thing updated; no file content or commit changed. Any of those files will show as a whole-file change again as soon as it is edited or its timestamp changes, so the §6 decision is still needed.

**Risk if ignored:** a future broad staging command would commit 217 whole-file line-ending rewrites. C9.5 already forbids broad staging; explicit-path staging of LF files is unaffected.

## 4. Finding: no runtime for verification on this machine

| Tool | Found |
|---|---|
| `python3` | `/usr/bin/python3` **3.9.6** (`backend/pyproject.toml` requires `>=3.11`) |
| `python3.11`/`3.12`/`3.13`, Homebrew, `uv`, `pyenv`, `conda`, `pipx` | not found |
| Docker, `psql`, `pg_ctl`, `initdb` | not found |

So neither the no-database suite (last observed 2026-12-09: 174 passed + 30 skipped, on Windows) nor the marked database suite (32 passed 2026-12-09) can be re-run here. **No test was executed this session.** Earlier evidence stays historical; it is not re-confirmed on macOS.

Installing a Python runtime or PostgreSQL changes the system and needs the owner's authorization. Recorded as `B-13`.

## 5. Finding: no Git identity configured on this Mac

`git config user.name` and `user.email` are unset (repository and global). Earlier commits on this branch are authored `ladychka`. C9.13 forbids the agent from setting or changing Git identity, so **no local commit was made this session**. This log and the register rows are uncommitted working-tree changes. Recorded as `B-14`.

## 6. Owner decisions needed (nothing assumed)

1. **Line endings:** whether to set `git config core.autocrlf true` in this repository (matches the Windows checkout; status becomes clean and commits stay LF), or to renormalize the working tree to LF. The agent recommends the local config setting because it changes no file.
2. **Runtime:** whether to install Python ≥3.11 (and optionally a disposable PostgreSQL 16) so the suites can be re-verified on macOS.
3. **Git identity:** the owner sets `user.name`/`user.email` for this repository, after which this log can be committed under C9.
4. **Path wording:** outer `AGENTS.md`/`CLAUDE.md` name `E:\Thesis\SmartOCR`; the owner decides whether to amend them (the agent did not edit them).

## 7. Status

- Code, tests, schema, migrations: **unchanged**.
- Verification: **Not run** (`B-13`).
- Documentation: this log plus the `BLOCKERS_AND_DECISIONS.md` rows (`B-13`, `B-14`, handling-log row): **Updated, uncommitted** (`B-14`).
- Next eligible work: unchanged from 2026-12-10. That means the student's line-by-line review, Kimheang's reply (B05 gate) and supervisor confirmation (`B-09`). Once `B-13` is resolved, re-run the no-DB suite on macOS as environment evidence.

## 8. Second session start, same day ("work on it following the implementation plans")

Re-ran initialization read-only. Results:

| Check | Result |
|---|---|
| Shared `smartocr/AGENTS.md` | SHA-256 `1ef5268b…cbcda1b2`, 7,969 bytes. Unchanged, no drift |
| Root / remote / branch | `/Users/macbook/Downloads/SmartOCR/smartocr`, `origin` = `Kimheang-code-IT/smartocr`, `feature/49-backend-foundation`, ahead 1 of upstream |
| `git fetch origin` | exit 0, no new refs. `B-02` unchanged |
| `B-13` runtime | Still open: only `/usr/bin/python3` 3.9.6; no Python ≥3.11, Homebrew, uv, Docker or PostgreSQL |
| `B-14` Git identity | Still open: `user.name`/`user.email` unset, so no commit was made |
| Kimheang reply | None recorded (handoff §0.1). The §0.5 follow-up is still "prepared, not sent" |

**Task selection:** every V2.0 row in the extended report's *Remaining development opportunities* table (`handoffs/2026-12-09-extended-autonomous-report.md`) depends on `B-04`/`B-05`/`R-08`, `D3`/`D5`/`D6`, `B-11`, Q-08 policy values, or the student's own review. Separately, `B-09` (supervisor authorization of AI-assisted implementation) and `B-13` mean any new code could not be authorized or verified here. **No implementation task was started.** No code, test, schema or register status changed. This section is the only edit.

## 9. Runtime installed and suites re-run (resolves `B-13`)

The owner answered the §6 question 2: "yes, install Python 3.11 and PostgreSQL 16".

- Installed, user-local and without `sudo`: uv 0.13.15 (`~/.local/bin`), CPython 3.11.18 (uv-managed) and PostgreSQL 16.13 binaries (`~/.local/pgsql16`, zonky Maven build). Both downloads were checksum-verified. The shell profile was not edited, so `~/.local/bin` is not on `PATH`.
- `backend/.venv` was created from `pyproject.toml` with the `dev` extra. It is git-ignored.
- Results: without a database, **174 passed + 30 skipped**. Against a disposable loopback `smartocr_macos_test`, **204 passed, 0 skipped, exit 0** (32 `db`). The guard refused a run without `SMARTOCR_TEST_ALLOW_DESTRUCTIVE` (`authorization_missing`). The cluster was then stopped and deleted.
- Evidence: `evidence-index/2026-12-14-macos-runtime-and-suites.md` (`EV-2026-12-14-01`).

**Status:** `B-13` resolved; the existing suites are re-verified on macOS for the stated tests only. No code changed and nothing is approved. `B-14` is still open, so all 2026-12-14 records remain **uncommitted**. Questions 1 (line endings), 3 (Git identity) and 4 (path wording) in §6 are still open.

## 10. Git identity supplied (resolves `B-14`)

The owner supplied their email, the repository URL (matches `origin`) and the GitHub profile `Ladychka`. The agent set the identity **repository-local only**, as `user.name = ladychka` plus the same email already on the owner's 56 earlier commits, so attribution is consistent. Global config is unchanged. Recorded as `DEC-17`. The 2026-12-14 records are then committed locally under C9. **Nothing was pushed.**

Still open from §6: question 1 (line endings, `core.autocrlf`) and question 4 (path wording in the outer policy files).
