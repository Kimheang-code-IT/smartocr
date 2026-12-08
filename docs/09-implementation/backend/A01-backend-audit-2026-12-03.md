# A01 — Backend Audit, Documentation Gaps and Schema Reconciliation

## 1. Identification

| Field | Value |
|---|---|
| Record ID | A01 |
| Title | Backend audit, documentation gaps and schema reconciliation |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-03 |
| Issue / requirement | Backend foundation workstream — issue text **UNVERIFIED** (no GitHub access this session). Scope taken from `docs/BACKEND_WORKSTREAMS.md:18` ("BE-01 Foundation, #49") and `SmartOCR_Vongvechika_Implementation_Checklist.md:11` (A01) |
| Phase / week | P3 (Weeks 6–8), planning |
| Status (design) | Proposed |
| Status (implementation) | Implemented — documentation only, no application code |
| Status (verification) | **Not run** for behaviour — no code to test. The file/Git observations in §3 were re-verified on 2026-12-03 (`evidence-index/2026-12-03-A01-state-verification.md`, `EV-A01-01`); that is not a test result |
| Branch / commit / PR | None. Audited tree = `main@c8487f5` (`origin/HEAD`). Branch-base problem recorded as `B-02` |
| Reviewer | Pending: Kimheang (interfaces/security), Sokry (document consistency) |

**Scope:** read-only audit of the repository as it exists on 2026-12-03, plus the documentation records listed in §12.
**Non-scope:** writing application code, SQLAlchemy models, Alembic migrations, API routes, tests, or resolving D1–D9.

## 2. Method

Commands executed (PowerShell, `E:\Thesis\SmartOCR\smartocr`):

| Command | Purpose | Result |
|---|---|---|
| `git rev-parse --show-toplevel` | confirm repository root | `E:/Thesis/SmartOCR/smartocr` |
| `git remote -v` | confirm remote | `Kimheang-code-IT/smartocr` (fetch/push) |
| `git branch -vv`, `git branch -r` | branch inventory | only local `main`; remote `develop`, `staging`, `main`, 4 feature/release refs |
| `git log --oneline --graph -8 --all --decorate` | base relationship | `origin/develop` = `ac7460c`; `main` = `c8487f5` |
| `git merge-base --is-ancestor origin/develop main` | divergence test | exit 0 → develop **is** an ancestor of main |
| `git rev-list --left-right --count origin/develop...main` | counts | `0  5` → main is 5 commits ahead, develop has 0 unique commits |
| `git hash-object AGENTS.md` / `git rev-parse HEAD:AGENTS.md` | shared rules integrity | both `ebe9e5a3…` → **unmodified** |
| `git status --short` | working tree | clean except untracked `Appendix/` |
| `Get-ChildItem backend -Recurse -File` | backend inventory | **16 files, all README.md** |
| `Get-ChildItem docs -Recurse -File` | documentation inventory | 33 files |

Not executable this session: GitHub issue/PR inspection (no `gh` CLI, no GitHub connector), live Eraser diagram inspection (workspace requires authentication).

## 3. Verified baseline

**Verified directly on 2026-12-03:**

- `backend/` contains 16 files, every one a `README.md` (module plan only). No `main.py`, `pyproject.toml`, `requirements.txt`, `alembic.ini`, models, routers, services, repositories, fixtures or tests.
- `infrastructure/` contains no Compose file, Nginx config or deployment script.
- `.github/` contains only `ISSUE_TEMPLATE/task.md` and `pull_request_template.md` — **no CI workflow**, so no automated evidence can exist yet.
- No `docs/09-implementation/`, no decisions/ADR directory, no data dictionary, no test-evidence directory (checked before creating this one).
- `frontend/` is tracked and present on `main`; the frontend integration commit `29756fa` is on `main` but **not** on `origin/develop`.

**Recorded by the repository, not re-executed today:**

- `docs/07-agent/CURRENT_STATE.md:16-19` records frontend `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm build` (23 routes) and `pnpm dev` serving `/login` 200 on 2026-12-02. This audit did not re-run them; treat as *recorded, not re-verified on 2026-12-03*.

**Explicitly unverified:** every GitHub issue/PR status, the 17-table Eraser ERD contents, any OCR/performance/security/UAT metric.

### 3.1 Re-verification before review (same date, later session)

The state above was re-checked instead of assumed. Results: HEAD still `c8487f5`; `AGENTS.md` still hashes to `ebe9e5a3…`; `origin/develop...main` still `0  5` and still without `frontend/`; `backend/` still 16 files with **0 non-README** files; no `alembic.ini`, `pyproject.toml`, `requirements.txt`, Compose file or CI workflow. The only delta is the 8 records created by these sessions (`docs/` 33 → 41 files).

Anonymous `GET https://api.github.com/repos/Kimheang-code-IT/smartocr/issues/49` returned **404**, confirming the repository cannot be read without credentials — so issue text remains `UNVERIFIED` (`B-01`), not missing.

Commands and raw output: `evidence-index/2026-12-03-A01-state-verification.md`.

## 4. Documentation audit

33 files under `docs/` (8 sections + 5 root-level documents). Reusable material found:

| Existing document | Reusable as |
|---|---|
| `docs/06-testing/TEST_STRATEGY.md:18-28` | Test-case format (`T-API-001`, expected/actual/evidence) |
| `docs/03-development/MODULE_SPECIFICATIONS.md:21-29` | Per-module specification template |
| `docs/07-agent/AGENT_HANDOFF.md:5-37` | Session handoff structure |
| `docs/07-agent/AGENT_WORKFLOW.md:20-31` | Output contract |
| `docs/05-devops/ENVIRONMENT.md` | Secret/config inventory (not yet read in depth) |

### Documentation gaps and defects

| ID | Finding | Evidence |
|---|---|---|
| DEF-01 | Stale guide count: repo `README.md:34` and `smartocr/AGENTS.md:4` claim "26 structured guides"; the tree holds 32 content documents plus the index | `Get-ChildItem docs -Recurse -File` → 33 |
| DEF-02 | Contradictory issue references: `backend/tests/README.md` cites "issues #37 and #50–#52"; `backend/worker/README.md` cites "issue #26"; the canonical backend set is #49–#58 | `docs/BACKEND_WORKSTREAMS.md:16-27` |
| DEF-03 | D1–D9 exist only in the **outer, untracked** `GAP_ANALYSIS_AND_PLAN.md`; no decision record exists in the repository | outer file `:13-23`; `docs/` has no decisions directory |
| DEF-04 | The outer `SYSTEM_DESIGN_DIAGRAMS.md` links a different diagram set than the live registry (only diagram 05 matches) | outer `:11-15` vs `docs/02-architecture/ERASER_DIAGRAMS.md:11-15` |
| DEF-05 | No data dictionary. Fields exist only in the inaccessible Eraser ERD; `DATABASE_DESIGN.md` lists entities, not columns | `docs/02-architecture/DATABASE_DESIGN.md:7-23`, `:58` |
| DEF-06 | No requirements→design→test traceability matrix | absent from `docs/` |
| DEF-07 | No API error-code registry; one example code only, while the frontend defines 12 distinct error codes | `API_DESIGN.md:11` vs `frontend/lib/types.ts:302-314` |
| DEF-08 | `frontend/SMARTOCR_HANDOFF.md` is one unbroken line (no newlines), which makes review and diffing impractical | file read, 1 line |
| DEF-09 | Ownership of the planned per-module `permissions.py` is unspecified, although it is a security boundary | `backend/README.md:44-54` vs `:58-66` |
| DEF-10 | Shared index `docs/README.md` does not list `docs/09-implementation/`; discoverability requires a reviewed edit by the documentation owner (Sokry) | `docs/README.md:13-70` |

## 5. Architecture and module boundaries

- One FastAPI application, modular monolith, nine modules, one PostgreSQL database (`backend/README.md:8-11`).
- Ownership split: `documents` and `ocr` → Vongvechika; `auth`, `users`, `classification`, `extraction`, `ai_assistant`, `reports`, `developer_api` → Kimheang (`backend/README.md:26-36`).
- Boundary rules: a module never calls another module's repository; cross-module calls go through the owning service; authorization is enforced at service/repository level, not only in routers (`backend/README.md:56-66`).
- The worker is a **separate process** sharing `backend/app/` contracts and `core/` settings, not a second application (`backend/worker/README.md:9-16`).

**Consequences for this workstream (all provisional):**

1. `documents`/`ocr` repositories must be account-scoped, but the account/user tables belong to Kimheang's `users` module. No shared account-context contract exists yet → A02 must define it before any repository is written.
2. The worker is told to read metadata "through module services, not raw DB access" (`backend/worker/README.md`), but it also needs its own DB session to claim jobs. The interface between the claim loop and the `ocr` service is undefined.
3. `backend/worker/README.md` requires deployment as a dedicated container, which is consistent with the five-container design but is still a *proposal* (D2, D3).

## 6. Dependencies on Kimheang's API and security work (A02 inputs)

| # | Question that must be answered before backend implementation | Source |
|---|---|---|
| Q1 | Exact identity payload passed from the route layer to services: `account_id`, `actor_id`, role, scopes? | `API_SECURITY.md:13` |
| Q2 | One typed error envelope and the full error-code list (the frontend has 12 codes) | `API_DESIGN.md:11`, `frontend/lib/types.ts:302-314` |
| Q3 | Who validates the uploaded file (type/size/page limits) — route or service? What are the approved limits? | `API_DESIGN.md:36`, `frontend/lib/config/env.ts:35-47` |
| Q4 | Upload flow: does the browser send bytes to FastAPI, or does FastAPI issue a presigned R2 URL? | not specified anywhere |
| Q5 | Job submission response shape and status code (documented as 202 + job id) | `API_DESIGN.md:9`, `:27-33` |
| Q6 | Pagination contract (the frontend expects `{items,page,pageSize,total,totalPages}`) | `frontend/lib/types.ts:174-180` |
| Q7 | Idempotency key transport (header name?) for `POST /ocr/extract` and document upload | `API_DESIGN.md:36` (mentions idempotency, unnamed) |
| Q8 | API-key verification interface: who hashes, who compares, what is stored | `API_SECURITY.md:16` |
| Q9 | Request-ID propagation into service logs | `API_DESIGN.md:11`, `API_SECURITY.md:19` |
| Q10 | Which job states the API exposes, and how `not_processed`/`needs_review` map to backend states | `frontend/lib/types.ts:12-18` vs `docs/02-architecture/OCR_PIPELINE.md:19` |
| Q11 | Whether the API or the service owns status transitions (state machine location) | `OCR_PIPELINE.md:19` |
| Q12 | R2 presigned URL lifetime and who generates it | `API_SECURITY.md:16-22`, `DATABASE_DESIGN.md:30` |

## 7. Schema reconciliation (Decision 2)

Baseline: `docs/02-architecture/DATABASE_DESIGN.md` — 12 candidate entities (`:7-21`) plus 5 proposed tables (`:48-56`), with field rules at `:58`. **This is a provisional reference, not an approved physical schema.**

### 7.1 Entity coverage against requirements and frontend model

| Entity | Status in docs | Requirement | Frontend counterpart | Finding |
|---|---|---|---|---|
| `users` | candidate | FR-10 | `User` (`types.ts:31-40`) | Frontend has `disabled`, `lastLoginAt`, `position`; no columns recorded |
| `accounts` | candidate | FR-07/10 | not modelled | No account/tenant object in the frontend at all |
| `memberships / roles` | one row, two concepts | FR-10 | `User.role`, `RoleDefinition` (`types.ts:29,60-67`) | Conflated; needs two entities |
| `documents` | candidate | FR-01/07 | `Document` (`types.ts:101-132`) | Frontend also stores `ocrStatus`, `category`, `languages`, `notes`, `pageCount` on the document |
| `document_pages` | candidate | FR-02 | implicit via `pageCount` | No page-level UI model |
| `ocr_jobs` | candidate | FR-02 | `OcrJob` (`types.ts:136-148`) | Frontend has `attempt`, `errorCode`, `errorMessage`; docs add model version/lease fields |
| `ocr_results` | candidate | FR-02/03 | `extractedText` on Document | Frontend flattens per-page results into one string |
| `extracted_fields` | candidate | FR-05 | `extractedFields` map on Document | Row-per-field table vs key-value map on the document |
| `corrections` | candidate | FR-03 | `correctedFields` map, **no history** | Frontend cannot represent version history or actor |
| `api_keys` | candidate | FR-11 | `ApiKeySummary` (`types.ts:182-191`) | `lastUsedAt`, `expiry` not recorded in the DB row |
| `api_usage` | candidate | FR-11/FR-12 | `UsageEvent`/`UsageSummary` | Frontend expects `quotaLimit`/`quotaUsed` |
| `audit_events` | candidate | FR-10 | `AuditLogEntry` (`types.ts:71-80`) | Frontend needs `doctype` and `severity`; not recorded |
| `document_types` | proposed, unapproved | FR-04 | `DocumentCategory` | Depends on D7 |
| `document_classifications` | proposed, unapproved | FR-04 | `category` field | Depends on D7 |
| `ocr_job_attempts` | proposed, unapproved | FR-02 | `attempt` counter only | Attempt history has no frontend consumer |
| `quota_policies` | proposed, unapproved | FR-11 | `quotaLimit` | Depends on approved quota semantics |
| `export_jobs` | proposed, unapproved | FR-08 | no export job model | Frontend exports are synchronous mock calls |

### 7.2 Missing entities (present in requirements or frontend, absent from the schema)

| ID | Gap | Evidence |
|---|---|---|
| M-01 | **Folders.** Frontend has a full folder tree (`parentId`, `trashedAt`, rename/move/copy); no folder entity, no hierarchy, no path/parent columns | `frontend/lib/types.ts:88-97`, `frontend/lib/api/contracts.ts:38-50`; absent from `DATABASE_DESIGN.md:7-21` |
| M-02 | **AI assistant persistence** (threads/messages) has no table, although FR-06 is listed as optional scope | `frontend/lib/types.ts:220-237`; `SMARTOCR_REQUIREMENTS.md:33` |
| M-03 | **Role permission matrix** (doctype × action) used by the admin Roles screen has no table | `frontend/lib/types.ts:44-67` |
| M-04 | **Trash/restore semantics** are implied by "soft-delete" wording but no field, constraint or retention rule is defined | frontend `trashedAt`; `DATABASE_DESIGN.md:30-31` |
| M-05 | **Dedupe/content hash** needed by C01 is not in the documents field list | checklist C01; absent from `:58` |
| M-06 | **Language tags** per document/page have no storage location | `types.ts:124`, `OCR_PIPELINE.md:28` (D5) |

### 7.3 Shape and semantic mismatches

| ID | Mismatch | Evidence |
|---|---|---|
| M-07 | Job states: frontend has 6 (`not_processed`, `queued`, `processing`, `needs_review`, `completed`, `failed`); backend design has 5 with no `not_processed`/`needs_review` | `types.ts:12-18` vs `OCR_PIPELINE.md:19` |
| M-08 | Status source of truth: the frontend denormalizes `ocrStatus` onto the document *and* keeps a separate job list; the DB has both `documents.status` and `ocr_jobs.status` with no rule about which wins | `types.ts:111,136-148`; `DATABASE_DESIGN.md:13-15` |
| M-09 | Corrections: frontend keeps a single corrected map (last write wins), the design requires versioned history with actor/time | `types.ts:121-122` vs `DATABASE_DESIGN.md:18`, `MODULE_SPECIFICATIONS.md:68` |
| M-10 | Extracted fields: frontend is a `string|number|null` map; the design proposes typed rows with provenance and confidence | `types.ts:99,120` vs `DATABASE_DESIGN.md:17` |
| M-11 | Identifier format: fixtures use readable string IDs (`u-demo-analyst`, `role-owner`), the candidate schema uses UUID PKs → the HTTP adapter will need a mapping or the schema must use string IDs | `frontend/lib/mock/fixtures.ts`; `DATABASE_DESIGN.md:58` |
| M-12 | Role vocabulary: frontend `owner|member|viewer`; requirements say "Admin/User/Developer"; the admin screen shows a doctype×action matrix | `types.ts:29`, `SMARTOCR_REQUIREMENTS.md:37`, `types.ts:54-58` |
| M-13 | Upload limits: frontend allows 10 MB and 8 extensions incl. `svg`, `txt`, `csv`; the server contract has no approved numbers | `env.ts:35-47`; `API_DESIGN.md:36` |
| M-14 | Classification: the frontend hard-codes 5 categories; classification scope (D7) is unresolved and the tables are unapproved | `types.ts:22-27`; `GAP_ANALYSIS_AND_PLAN.md:21` |
| M-15 | Report aggregates imply indexes on job timestamps/status/account that are not listed anywhere | `types.ts:272-300`; `DATABASE_DESIGN.md:27` (general statement only) |
| M-16 | Audit severity/doctype: no fields recorded for a UI that filters by them | `types.ts:69-80` |

## 8. Frontend/backend contract coverage

The frontend contract surface is **47 operations** (`frontend/lib/api/adapters/http-adapter.ts:26-88`). The documented API is **13 operations** (`docs/02-architecture/API_DESIGN.md:14-25`); the frontend's own "future routes" list only **8** (`frontend/lib/config/env.ts:67-76`) and omits every `/documents` route.

| Coverage | Count | Operations |
|---|---|---|
| Direct documented route | 10 | `documents.list`, `documents.get`, `documents.upload`, `ocr.start`, `ocr.getJob`, `keys.list`, `keys.create`, `keys.revoke`, `reports.getReport`, `reports.getUsage` |
| Route exists but semantics differ | 3 | `documents.rename` (PATCH), `documents.trash` and `documents.removePermanently` (one DELETE cannot express both) |
| No documented route | 34 | `documents.getPath`, `listAllFolders`, `createFolder`, `move`, `copy`, `searchAll`, `updateExtraction`, `restore`; `ocr.listJobs`, `listJobsForDocument`, `retry`; all 3 `assistant`; `keys.rotate`; all 5 `auth`; `reports.getDashboard`, `listActivity`, `listUsageEvents`; both `preferences`; all 9 `admin` |

Additional contract facts that constrain the backend:

- `documents.get` returns a **union** (`Folder | Document`), so the API must either return a discriminated union or split the routes.
- `Document.category` and `Document.ocrStatus` are displayed as document fields, not job/derived data (`types.ts:110-111`).
- The mock uses `MockApiError` with `code` + `status`; the documented envelope nests `error.code/message/request_id` (`types.ts:316-328` vs `API_DESIGN.md:11`). These must be reconciled once, not twice.

## 9. Decision impact (D1–D9)

| ID | Topic | Affects A01? | Effect on this workstream | Handling |
|---|---|---|---|---|
| D1 | Ownership reconciliation | **Yes** | Determines who owns which tables/services; the frontend and requirements also disagree on role vocabulary (M-12) | Reported, not resolved (`docs/01-project/TEAM_ROLES.md` says confirmed 2026-12-01 — conflict with `GAP_ANALYSIS_AND_PLAN.md:15` recorded) |
| D2 | Monolith vs five containers | **Yes, indirect** | Worker packaging and whether the worker shares the app package (B01/B02) | Kept as proposal; worker assumed separate entrypoint sharing `backend/app/` |
| D3 | Queue mechanism | **Yes** | Blocks the claim/lease design (D03) | Postgres-backed approach may be drafted, not adopted |
| D4 | OIDC provider | **Yes, interface** | `users.oidc_subject`, session model, role claims | Columns left provisional; Kimheang owns the choice |
| D5 | OCR output contract | **Yes** | Determines page/result/field tables and `not_processed`/`needs_review` mapping | Fields marked provisional (M-07, M-09, M-10) |
| D6 | Search method | **Yes** | Index choice for `F04` (FTS vs `pg_trgm`) | No index decisions taken |
| D7 | Classification scope | **Yes** | `document_types`/`document_classifications` may be out of scope | Excluded from baseline; recorded as unapproved |
| D8 | Storage-efficiency metric | Partly | Adds hash/dedupe fields (M-05) but no metric logic | Deferred; does not block schema shape |
| D9 | Dataset consent | **No for design** | Affects fixtures and evaluation evidence only | Not blocking A01; binding for E/H evidence |

## 10. Blockers

Full register, with categories and owners: `docs/09-implementation/traceability/BLOCKERS_AND_DECISIONS.md`.

Summary for A01:

- **Analysis-blocking:** `B-01` GitHub issues unreadable; `B-03` Eraser ERD inaccessible. Neither prevented the local audit.
- **Design-approval-blocking:** `B-04` no approved schema; `B-05` A02 interface sheet pending; D1/D3/D4/D5/D6/D7.
- **Implementation-blocking:** `B-02` branch base divergence; `B-06` Python conventions; `B-09` academic authorization to start coding.
- **Integration/verification-blocking:** `B-08` no CI, no PostgreSQL instance, no FastAPI app to integrate against.

## 11. A01 acceptance criteria — result

| ID | Criterion | Result |
|---|---|---|
| AC-01 | All 14 authorized sub-tasks addressed | Met — §2–§10 |
| AC-02 | Every finding cites a file/command | Met |
| AC-03 | All 12 candidate + 5 proposed entities reconciled | Met — §7.1 |
| AC-04 | All 47 frontend operations mapped | Met — §8 |
| AC-05 | D1–D9 each marked affected / not affected with reason | Met — §9 |
| AC-06 | Blocker register with category, owner, unblocked work | Met — linked register |
| AC-07 | Verified vs recorded-not-reverified baseline separated | Met — §3 |
| AC-08 | No fabricated issue status, test result or approval | Met — issue text marked UNVERIFIED, no tests claimed |
| AC-09 | Branch base situation recorded with recommendation | Met — `B-02` |
| AC-10 | Next steps with dependencies | Met — §13 |

**Review status:** pending. A01 is *implemented as documentation* and *not verified by a teammate*.

## 12. Sources inspected

Repository: `README.md`, `AGENTS.md` (hash-verified unchanged), `docs/README.md`, `docs/SMARTOCR_REQUIREMENTS.md`, `docs/BACKEND_WORKSTREAMS.md`, `docs/01-project/{REQUIREMENTS,TEAM_ROLES}.md`, `docs/02-architecture/{SYSTEM_ARCHITECTURE,DATABASE_DESIGN,API_DESIGN,OCR_PIPELINE,ERASER_DIAGRAMS}.md`, `docs/03-development/{MODULE_SPECIFICATIONS,CODING_STANDARDS,DEVELOPMENT_SETUP,GIT_WORKFLOW}.md`, `docs/04-security/API_SECURITY.md`, `docs/06-testing/TEST_STRATEGY.md`, `docs/07-agent/{CURRENT_STATE,AGENT_WORKFLOW,AGENT_HANDOFF}.md`, all 16 `backend/**/README.md`, `frontend/lib/types.ts`, `frontend/lib/api/contracts.ts`, `frontend/lib/api/adapters/http-adapter.ts`, `frontend/lib/config/env.ts`, `frontend/lib/mock/fixtures.ts` (ID format only).

Outer workspace (untracked): `AGENTS.md` (personal policy), `SYSTEM_DESIGN_DIAGRAMS.md`, `GAP_ANALYSIS_AND_PLAN.md`, `SmartOCR_Vongvechika_Implementation_Checklist.md`.

## 13. Next steps

| Step | Depends on | Can start now? |
|---|---|---|
| A02 — draft service interface sheet + the 12 questions in §6, send to Kimheang for review | nothing (draft), Kimheang (review) | Yes |
| A03 — candidate 3NF logical model resolving M-01…M-16 | A02 answers; D5/D7 direction | Partially |
| A04 — per-table constraints/index/retention checklist | A03 | No |
| A05 — ADR/decision register for D1–D9 | team/supervisor | Register started; decisions cannot be made here |
| B01 — Python/runtime/dependency conventions | Kimheang agreement | No |
