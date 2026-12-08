# Blockers and Decisions — Persistent Register

**Owner:** Un Vongvechika (@Ladychka)
**Started:** 2026-12-03 (A01)
**Purpose:** One durable place for open blockers and already-made decisions, so future sessions do not re-ask answered questions.

**Rules for this file**

- A blocker stops only the activities listed in its "Blocks" column. Everything else continues.
- A decision is recorded with date, who made it and what it authorizes. Do not reopen without new evidence.
- GitHub issue/PR state is never asserted from memory: mark `UNVERIFIED`.

---

## Part 1 — Decisions already made (do not re-ask)

| ID | Date | Decided by | Decision | Authorizes |
|---|---|---|---|---|
| DEC-01 | 2026-12-03 | Vongvechika | Implementation records live in `docs/09-implementation/` with the approved sub-structure; existing numbered directories are not renamed or reorganized | Creating records under `docs/09-implementation/` only |
| DEC-02 | 2026-12-03 | Vongvechika | `docs/02-architecture/DATABASE_DESIGN.md` is a **provisional** working baseline, not an approved schema; reconciliation must be recorded and the live Eraser ERD remains an open dependency | Draft schema reconciliation, not migrations |
| DEC-03 | 2026-12-03 | Vongvechika | `develop` is the intended integration branch; no implementation work directly on `main`; local feature branch `feature/49-backend-foundation-planning` is the intended carrier | Branch naming/strategy (blocked at the base — see B-02) |
| DEC-04 | 2026-12-03 | Vongvechika | A01 scope = repository audit + planning documentation only; no application code | Documentation work only |
| DEC-05 | 2026-12-03 | Vongvechika | Shared `smartocr/AGENTS.md` is read-only and must not be modified | — (constraint) |
| DEC-06 | 2026-12-03 | Vongvechika | D1–D9 remain open; no assumption may resolve them | — (constraint) |
| DEC-07 | 2026-12-03 | Vongvechika | Continue the roadmap's planning tasks (A02 drafted, A03 at entity level) as documentation only, because their dependencies are review/answers rather than missing work | Producing `A02` and updating personal records. **Does not** authorize application code, migrations or tests |
| DEC-08 | 2026-12-07 | Vongvechika (student owner) | Proceed with **B01/B02 only**: runtime/dependency proposal and engine/session lifecycle code, on local branch `feature/49-backend-foundation`, with tests against a disposable PostgreSQL. Supervisor clarification for AI-assisted implementation remains undocumented | Writing and testing the B01/B02 files. **Does not** authorize B03+ (models, migrations), commits/pushes, shared-document edits or any team decision |
| DEC-09 | 2026-12-07 | Vongvechika (student owner) | Proceed with **B03/B04 as an unapproved provisional draft**: 11 core tables, 3 reversible migrations, ORM models and 18 constraint/migration tests, uncommitted on the local branch. The draft exists so the schema review has concrete DDL; it is **not** schema approval | The B03/B04 draft only. **Does not** authorize merging, pushing, applying to a shared/staging database, or treating the schema as reviewed |
| DEC-10 | 2026-12-08 | Vongvechika (workspace owner) | **Amends DEC-09 for local Git only; DEC-09 itself is retained unchanged above.** Standing authorization to stage reviewed paths and create task-scoped **local checkpoint commits** on `feature/49-backend-foundation`, per the outer `AGENTS.md` C9 policy (§C9.2, C9.15). All substantive limits of DEC-08/DEC-09 are unchanged: the schema remains unapproved provisional work | Staging explicitly reviewed files and creating local commits on that one branch, and recording the actual commit hashes in these registers. **Does not** authorize push, PR, merge, branch rewriting, migrations on shared environments, deployment, shared-document publishing, a handoff being sent, or treating any draft as approved/verified |
| DEC-11 | 2026-12-08 | Vongvechika (workspace owner) | Authorise correcting the overstated `AC-08` acceptance claim in the B02 record: constraint naming was recorded as "Met" while no model existed. The original wording stays visible (struck through) and the corrected text separates code inspection, implemented behaviour and test verification | Editing the B02 record's `AC-08` row and the `DEF-B02-08` cell. **Does not** change any B02 implementation/verification status, does not authorise the same correction for `AC-07` (left as recorded and flagged), and does not authorise code or test changes |

## Part 2 — Open blockers

| ID | Blocker | Category | Blocks | Does not block | Owner to resolve | Recorded |
|---|---|---|---|---|---|---|
| B-01 | No GitHub access this session (no `gh` CLI, no GitHub connector) → issues #49/#50/#52–#55/#58 and PR status cannot be read | Analysis | Issue-text acceptance criteria, issue-state claims, board updates | All local file audit, schema/contract reconciliation | Vongvechika (authenticate `gh` or paste issue bodies) | 2026-12-03 |
| B-02 | Branch base divergence: `origin/develop` (`ac7460c`) is an ancestor of `main` (`c8487f5`, +5 commits), and only `main` contains `frontend/` (`29756fa`) and the ownership-doc commits (`0cab5e9`, `b89581c`). A branch cut from `develop` cannot cite the frontend paths this audit references. **2026-12-07:** local `feature/49-backend-foundation` cut from `main`; still no PR and `develop` unchanged. **2026-12-08:** seven task-scoped local checkpoints created on that branch (`c1d778c`…`e1e1d44`); no push, PR or merge, so the integration blocker is unchanged | Implementation | Committing/PR-ing records, merging to `develop` | Local work on a branch cut from `main` | Kimheang (merge `main`→`develop`, or approve `main` as PR base) | 2026-12-03 |
| B-03 | Live Eraser ERD (17 candidate tables) is login-protected; exact columns/constraints cannot be compared | Analysis / design approval | Per-field reconciliation, A04 constraint checklist | Entity-level reconciliation (§7 of A01) | Vongvechika (export ERD text) or Kimheang (access) | 2026-12-03 |
| B-04 | No approved physical schema (names, types, constraints). **2026-12-07:** a core-slice migration/revision plan and B04 test matrix were written, then implemented as an **unapproved provisional draft** under `DEC-09` (11 tables, 18 tests passing). The schema is still not reviewed | Design approval | Merging B03, applying to any shared DB, B04 acceptance, C01–C06 | Local draft, tests, B05 design | Vongvechika + Kimheang review | 2026-12-03 |
| B-05 | A02 service-interface sheet **drafted 2026-12-03** but not agreed with Kimheang (A02 §12, Q1–Q20) | Design approval | C/D/E service contracts, repository signatures, schema fields | A03 at entity level; documentation | Kimheang | 2026-12-03 |
| B-06 | Python runtime/dependency/test conventions (B01). **2026-12-07:** `backend/pyproject.toml` now proposes Python ≥3.11, version ranges, sync psycopg2/SQLAlchemy and pytest config; nothing is agreed yet | Implementation | B03 onward (shared environment), CI | B01/B02 code (works on the observed local environment) | Kimheang + Vongvechika | 2026-12-03 |
| B-07 | D1, D3, D4, D5, D6, D7 unresolved (impact map for all D1–D9: `traceability/D1-D9_ADR_REGISTER.md`) | Design approval | Queue design, OIDC columns, OCR result shape, search indexes, classification tables | Everything not touching those areas | Team + supervisor | 2026-12-03 |
| B-08 | No CI workflow, no persistent PostgreSQL project instance, no FastAPI app. **2026-12-07:** disposable PostgreSQL 16.13 clusters ran the B02 suite (7 tests) and the B03/B04 suite (18 tests) successfully, then were deleted; this is still not a project environment | Integration / verification | Any automated evidence, H01/H02, G03 restore drill | Local-only test runs with a disposable cluster | Kimheang (DevOps #57) | 2026-12-03 |
| B-09 | Academic authorization for AI-assisted implementation (scaffolding, migrations, tests) is not documented as approved. **2026-12-07:** student-owner go-aheads recorded as `DEC-08` (B01/B02) and `DEC-09` (B03/B04 draft); supervisor confirmation is still absent | Implementation | Merging/claiming completion of B03+ | Local draft work, documentation and design review | Vongvechika (confirm with supervisor) | 2026-12-03 |
| B-10 | `docs/README.md` does not index `docs/09-implementation/` | Documentation | Team discoverability of these records | The records themselves | Sokry (shared-doc owner) via reviewed PR | 2026-12-03 |
| B-11 | No R2 bucket, account or scoped credentials exist; bucket names, region and lifecycle rules cannot be inspected | Implementation / integration | C02–C04, C06 object lifecycle and reconciliation evidence | Storage-port design and key format (A02 §8) | Kimheang (DevOps #57) | 2026-12-03 |
| B-12 | The planning package the outer `AGENTS.md` §B6 names — `E:\Thesis\SmartOCR\plans\` with `README.md`, `MASTER_IMPLEMENTATION_PLAN.md`, `IMPLEMENTATION_CHECKLIST.md`, `DEPENDENCIES_AND_EVIDENCE.md` and `workstreams/A.md`–`I.md` — does not exist. The single-file `SmartOCR_Vongvechika_Implementation_Plan_V2.md` is used instead, as §B6 permits | Planning / documentation | Subtask-level traceability against the modular package only | All current work; the single-file V2 carries the same A01–I04 IDs, and no replacement package was invented | Vongvechika (create the package or amend §B6) | 2026-12-08 |

## Part 3 — Blocker handling log

| Date | Action | Outcome |
|---|---|---|
| 2026-12-03 | B-01, B-03 encountered during A01 | Local audit completed; issue text and ERD contents marked `UNVERIFIED`; no claim made about them |
| 2026-12-03 | B-02 encountered when selecting a branch | No branch created or switched; records written but uncommitted; recommendation recorded above |
| 2026-12-03 | Session start re-checked `B-01` and `B-02` | `gh` still absent; `origin/develop...main` still `0  5` and `origin/develop` still lacks `frontend/`. Both remain open; no new question asked |
| 2026-12-03 | A02 drafted (DEC-07) | Interface sheet produced; `B-05` moved from "not drafted" to "drafted, awaiting review"; three new contract findings (`F-A02-01…03`) recorded there and raised as `R-06`/`R-07` |
| 2026-12-03 | A01 review-preparation pass: state re-checked, not re-audited | No change to HEAD, branch counts, backend inventory or CI. Anonymous GitHub API `#49` → 404 → `B-01` still open. Evidence `EV-A01-01` added |
| 2026-12-04 | A03 drafted (entity-level logical model) | 22 baseline entities, 5 new findings (`F-A03-01…05`), `R-08` raised. `B-04` (approved physical schema) remains open; nothing executable produced |
| 2026-12-04 | A04 drafted (constraint/cascade checklist) | Per-table checklist for the same 22 entities, 5 correctness findings (`F-A04-01…05`, incl. NULL-uniqueness bugs), `R-09` raised. 21 planned tests, all `NOT RUN` |
| 2026-12-04 | A05 drafted (D1–D9 register) | Each decision mapped to concrete tables/services/tasks with owner and evidence-to-close; all remain `Open`. Register: `traceability/D1-D9_ADR_REGISTER.md`. Phase A complete as drafts |
| 2026-12-04 | Runtime verification of the existing application | Frontend: install, typecheck, lint, build (23 routes) and six routes served 200. Local disposable PostgreSQL 16.14 + psycopg2 round-trip and constraint enforcement confirmed, then removed. Evidence `EV-2026-12-04-01`. No backend exists, so no application code could be verified |
| 2026-12-07 | Session start re-checked `B-01`/`B-02`; `gh` still absent; `origin/develop...main` still `0  5`; `backend/` still only READMEs | `B-01`/`B-02` remain open; no new question asked about them |
| 2026-12-07 | B01/B02 started under `DEC-08` | Local branch `feature/49-backend-foundation`; `pyproject.toml`, settings, engine/session modules and 7 tests added. Tests executed 7/7 on a disposable PostgreSQL 16.13, then cluster deleted. No commit, no PR. `B-06`/`B-09` remain open for everything after B02 |
| 2026-12-07 | Read V2 plan; wrote C01/D01/E01 design inputs and B03/B05 plans | No DDL, model, migration or code. `B-04` (schema) and `B-05` (A02 contracts) unchanged, so B03 execution stays blocked. The plans record what is needed to unblock, not approval |
| 2026-12-07 | B03/B04 provisional draft under `DEC-09` | Alembic scaffolding, 11 core models, 3 reversible revisions and 18 tests added; 25/25 tests passed on a disposable PostgreSQL 16.13, then the cluster was deleted. `B-04`/`R-08`/`B-05` remain open; nothing committed, pushed or merged |
| 2026-12-08 | Session start re-check (read-only, no tests run) | `gh` still absent → `B-01` open; `origin/develop...main` still `0  5` → `B-02` open; branch still `feature/49-backend-foundation` with the same uncommitted tree (1 modified file, B01–B04 draft files, `docs/09-implementation/`, stray `frontend/.smoke.log`). No new question asked; no status promoted |
| 2026-12-08 | C9.15 reconciliation + C9.16 initial preservation checkpoint (outer `AGENTS.md` rev. 2026-12-08) | `DEC-10` recorded as an amendment of `DEC-09` with `DEC-09` retained unchanged. Seven task-scoped local checkpoints created: `c1d778c` (A01–A05 records), `e63113d` (B01), `8d8a41f` (B02), `9918e36` (C01/D01/E01 inputs), `df6a29d` (B03 draft), `4f5ac7a` (B04 tests), `e1e1d44` (B05 plan) — plus the register/commit-reference commit that follows. No test executed; nothing pushed, merged or deployed; no status promoted; `frontend/.smoke.log` left untracked and untouched; shared `smartocr/AGENTS.md` hash verified unchanged |
| 2026-12-08 | `AC-08` claim corrected under `DEC-11` | Original "Met" wording struck through and preserved; replaced by a three-layer statement (code inspection / implemented behaviour / test verification). B02 statuses unchanged; `AC-07` deliberately left as recorded and flagged in `DEF-B02-08` |
| 2026-12-08 | Three-module technical review of the committed foundation (`8d8a41f`, `df6a29d`, `4f5ac7a`) | 31 confirmed findings, 3 potential, 4 finding-level verification gaps and 10 open questions recorded in `B02 §10`, `B03 §11`, `B04-verification-review-2026-12-08.md` and consolidated in `FOUNDATION_REVIEW-2026-12-08.md`. No code or test changed, no test executed, no approval inferred, no D1–D9 or `R-07`/`R-08` question answered. `B-12` opened for the missing `plans/` package |

## Part 4 — Items requiring teammate review (not blockers)

| ID | Item | Reviewer |
|---|---|---|
| R-01 | Add `docs/09-implementation/` to the shared documentation index | Sokry |
| R-02 | Reconcile `backend/tests/README.md` (#37/#50–#52) and `backend/worker/README.md` (#26) with the canonical #49–#58 set | Kimheang |
| R-03 | Decide whether `docs/09-implementation/` becomes a team-wide convention | Team |
| R-04 | Confirm the frontend↔backend state vocabulary (`not_processed`/`needs_review`) | Kimheang + Vongvechika |
| R-05 | Copy the outer `GAP_ANALYSIS_AND_PLAN.md` D1–D9 register into the repository after review | Vongvechika + team |
| R-06 | Reconcile the two error-code vocabularies and widen the usage-chart status union (`F-A02-01`, `F-A02-02`) | Kimheang |
| R-07 | Add a version/ETag to `Document` and an expected-version argument to `updateExtraction`, or accept last-write-wins explicitly (`F-A02-03`) | Kimheang + Vongvechika |
| R-08 | Agree who authors the `accounts`/`users`/`roles`/`memberships` models and migrations: the `users` module is Kimheang's, PostgreSQL/Alembic is Vongvechika's (`F-A03-01`) | Kimheang + Vongvechika |
| R-09 | Decide how overlapping `quota_policies` periods resolve; the checklist cannot enforce it (`F-A04-04`) | Kimheang |
| R-10 | Shared `docs/07-agent/CURRENT_STATE.md` still states that no backend code exists; update it after the student review of B02 (shared doc, not edited from this workstream) | Kimheang / all members |
| R-11 | Schema-draft findings from the student review: cross-account role assignment (`F-B03-01`), inconsistent role-key case rule (`F-B03-02`), thin identity coverage (`F-B03-03`), cross-account document/folder owner (`F-B03-04`), folder cycles beyond self-parent (`F-B03-05`), missing folder-scoped date index (`F-B03-06`), partial `0002` coverage (`F-B03-07`), job↔document result mismatch (`F-B03-08`), no DB-enforced raw immutability (`F-B03-09`), retry bounds unchecked (`F-B03-10`), phantom attempt numbers (`F-B03-11`), partial `0003` coverage (`F-B03-12`). Recorded in B03 §10.5 and handoff questions 11–22; not fixed pending `R-08`/`D3`/review | Kimheang + Vongvechika |
