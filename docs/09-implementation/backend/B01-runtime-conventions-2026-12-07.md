# B01 — Python runtime, dependency and test conventions (PROPOSAL)

## 1. Identification

| Field | Value |
|---|---|
| Record ID | B01 |
| Title | Python runtime, dependency and test conventions |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-07 |
| Issue / requirement | #49 foundation, #50 database — issue text **UNVERIFIED** this session (no GitHub client, `B-01`) |
| Phase / week | P3→P4 transition (implementation foundation) |
| Status (design) | **Proposed** — awaiting Kimheang (B-06) |
| Status (implementation) | **In progress** — `backend/pyproject.toml` created as a proposal |
| Status (verification) | **Not applicable** — a conventions file is not executable behaviour; the dependent code is tested under B02 |
| Branch / commit / PR | `feature/49-backend-foundation` (created from `main@c8487f5`); locally committed 2026-12-08 as `e63113d` (C9 checkpoint, unapproved); no PR, not pushed |
| Reviewer | **Pending:** Kimheang (runtime, API integration, CI) |

**Scope:** Python language version, dependency declaration, test discovery and root directory conventions for `backend/`.
**Non-scope:** FastAPI application wiring, async/await choice for routes, container images, CI workflow, dependency lock tooling.

## 2. Problem and objective

`B-06` recorded that no `pyproject.toml`, `requirements.txt` or lockfile existed, while the needed packages existed only globally. Without a declared environment, any code written next cannot be reproduced on a teammate's machine or in CI, and version drift would invalidate later migrations and tests.

**Objective:** give the backend one declared Python environment and one test command, while leaving genuinely team-level choices visibly undecided.

**Acceptance criteria**

| ID | Criterion |
|---|---|
| AC-01 | Interpreter range and dependency set are declared in one file |
| AC-02 | `pytest` discovers `backend/tests` from `backend/` without installing the project |
| AC-03 | Non-PostgreSQL databases are impossible to select silently |
| AC-04 | Every version is traceable to an observed local package, not a guess |
| AC-05 | Choices owned by Kimheang are listed as open, not silently decided |

## 3. Context and dependencies

- Observed environment (2026-12-07): Python 3.13.5 (miniconda), SQLAlchemy 2.0.46, Alembic 1.18.3, psycopg2 2.9.11, pytest 9.0.2, FastAPI 0.128.5, Pydantic 2.11.7, pydantic-settings 2.6.1.
- `backend/README.md:12-22` fixes the tree (`app/`, `tests/`, `alembic/`, `worker/`).
- `docs/05-devops/ENVIRONMENT.md` and root `.env.example` already name `DATABASE_URL`; no new variable names are introduced for runtime settings.
- `B-06` (pending agreement) and `B-09` (academic authorization, student go-ahead recorded 2026-12-07, supervisor sign-off still pending).

## 4. Design

### 4.1 Proposed decisions

| Topic | Proposal | Why | Status |
|---|---|---|---|
| Interpreter | `>=3.11`, developed on 3.13.5 | 3.11 is the oldest version with the needed `X \| None` typing and current SQLAlchemy support; pinning 3.13 would exclude teammates | Proposed |
| Packaging | Declaration only, no build backend | The backend runs in place (`uvicorn app.main:app`); adding a build step buys nothing now | Proposed |
| Dependency file | `backend/pyproject.toml` `[project]` + `[project.optional-dependencies].dev` | Single source; `pip install -e ".[dev]"` or `uv sync` both work later | Proposed |
| Version ranges | Compatible-release ranges (`>=2.0.46,<2.1`) | Allows security patches without silent major upgrades | Proposed |
| DB driver | `psycopg2-binary`, synchronous SQLAlchemy | Matches installed packages; async is a separate, team-level decision (§4.2) | Proposed |
| Tests | `pytest` from `backend/`, `pythonpath = ["."]` | No editable install needed; simple CI command | Proposed |
| Import root | `app.*` (e.g. `from app.db.session import ...`) | Matches `backend/README.md` layout | Proposed |

### 4.2 Deliberately NOT decided here

1. **Sync vs async SQLAlchemy.** The first slice is sync because it is simpler to reason about, and the installed driver supports it. Async would change engine, session, tests and every repository signature. This is Kimheang's integration decision, not a data-layer one.
2. **Dependency manager / lockfile** (`pip` + `requirements.txt`, `uv`, Poetry). The `pyproject.toml` is interoperable; a lockfile choice is deferred.
3. **Python version actually installed in containers.** Owned by DevOps.
4. **FastAPI app entrypoint and lifespan wiring.** Owned by Kimheang.

### 4.3 Alternatives considered

- **`requirements.txt` instead of `pyproject.toml`.** Workable, but splits dependency and pytest configuration across two files and makes dev-only dependencies awkward.
- **SQLite for local development.** Rejected: the project depends on partial indexes, JSONB, `FOR UPDATE SKIP LOCKED` and `TIMESTAMPTZ`; SQLite would pass tests that PostgreSQL fails, which is the exact failure mode `B-08` warns about.
- **`asyncpg` + async SQLAlchemy now.** Rejected for this slice: it cannot be validated without the API layer that does not exist yet.

## 5. Database impact

None. `backend/pyproject.toml` declares drivers and test tooling only; it creates no table, migration or connection.

## 6. Interfaces and contracts

No service interface. The only contract introduced is the command:

```powershell
cd backend
python -m pytest
```

with an optional `SMARTOCR_TEST_DATABASE_URL` for tests that need PostgreSQL.

## 7. Tests

| ID | Scenario | Type | Expected | Actual | Evidence |
|---|---|---|---|---|---|
| T-B01-01 | `pytest` discovers tests from `backend/` with no install | configuration check | 7 tests collected | 7 collected | `evidence-index/2026-12-07-B02-pytest.md` |
| T-B01-02 | Declared packages import | configuration check | all import | all import at observed versions | same |

No test proves the *ranges* are correct on Python 3.11 or in a clean virtual environment. That is a real gap, not a pass.

## 8. Decisions and approvals

- `DEC-08` (2026-12-07, Vongvechika): proceed with B01/B02 implementation as the student owner, with supervisor sign-off still recorded as pending. This authorizes this slice only, not B03+.
- `B-06` remains open until Kimheang agrees §4.1/§4.2.

## 9. Limitations and follow-up

- Not installed into a clean virtual environment; only the developer's global environment was exercised.
- No lockfile, no CI job, no container image.
- The sync/async decision can invalidate `app/db/session.py`; it should be answered before repository code (B05) is written.
- Next step: ask Kimheang to confirm §4.1 and answer the four items in §4.2.
