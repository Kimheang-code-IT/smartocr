# Evidence — 2026-12-04 — Runtime verification of the existing application

**Record:** EV-2026-12-04-01
**Scope:** executed checks against the code that exists today (frontend) and the local toolchain (Node, Python, PostgreSQL).
**Not scope:** any backend feature — no backend code exists.

---

## 1. Environment

| Item | Value |
|---|---|
| Date | 2026-12-04 |
| OS / shell | Windows, PowerShell 5.1.26100.10068 |
| Node / pnpm | v22.18.0 / 10.30.3 |
| Python / pip | 3.13.5 / 26.0.1 |
| Docker | 29.7.2 |
| Tree | `main@c8487f5`, only `docs/09-implementation/` untracked |
| Shared `AGENTS.md` | `ebe9e5a33da89fb9b7a168031f9278e0e0348fa9` (unchanged) |

Python packages already present in the global interpreter: `fastapi`, `sqlalchemy`, `alembic`, `psycopg2`, `pydantic`, `pytest`, `uvicorn`. `psycopg` (v3) is **absent**. Presence is not an agreed dependency set (`B-06`).

---

## 2. Frontend — executed

| # | Command (cwd `frontend/`) | Observed | Exit |
|---|---|---|---|
| 1 | `pnpm install --frozen-lockfile` | lockfile accepted, install completed in 1m 48s | 0 |
| 2 | `pnpm typecheck` (`tsc --noEmit`) | no output (no errors) | 0 |
| 3 | `pnpm lint` (`eslint`) | **8 warnings, 0 errors** (7 unused-symbol, 1 React Compiler "incompatible library"; same class as the 2026-12-02 record) | 0 |
| 4 | `pnpm build` | Next.js 16.4.6, compiled in 35.6s, **23 routes** generated | 0 |
| 5 | `pnpm start -p 3100` + HTTP GET | see table below | 0 |

### Route smoke test (production server, unauthenticated)

| Path | Status | Bytes |
|---|---|---|
| `/login` | 200 | 27,202 |
| `/dashboard` | 200 | 17,729 |
| `/documents` | 200 | 18,570 |
| `/admin/roles` | 200 | 18,476 |
| `/api-platform/keys` | 200 | 18,464 |
| `/ocr` | 200 | 17,744 |

Interpretation: the app builds and serves. It does **not** show that any data is real — the UI is backed by the mock adapter (`frontend/lib/api/adapters/http-adapter.ts` is not wired to a server). All pages are server-rendered shells; no client interaction was exercised.

**No automated test files exist** (`**/*.{test,spec}.{ts,tsx}` → 0 results) even though `vitest` is a dependency. Nothing in this run is a unit/integration test.

---

## 3. Local PostgreSQL probe — executed and removed

A disposable container was used, then deleted; the unrelated `gdce-*` containers on this machine were not touched.

```text
docker run --rm -d --name smartocr-pg-probe \
  -e POSTGRES_PASSWORD=<throwaway> -e POSTGRES_DB=smartocr_probe \
  -p 55432:5432 postgres:16-alpine
```

| Check | Observed |
|---|---|
| `pg_isready` | accepting connections |
| `current_setting('server_version')` | **16.14** |
| connect via `psycopg2` from host | success |
| create table + insert + select | 1 row round-tripped |
| duplicate primary key | `UniqueViolation` → **enforced** |
| `CHECK (length(btrim(v)) > 0)` with `'   '` | `CheckViolation` → **enforced** |
| container removed afterwards | true |

This proves the local machine can run the planned database and drive it from Python. It does **not** prove any SmartOCR schema, migration or query, because none exists.

PostgreSQL version 16.14 is a probe result, **not** a version decision (`B-06`).

---

## 4. What this evidence supports

| Claim | Supported? |
|---|---|
| The frontend builds and serves 23 routes | **Yes**, 2026-12-04 |
| The frontend has no type or lint errors | **Yes** (8 warnings remain) |
| A local PostgreSQL + Python driver can be used for B04/H01 work | **Yes**, disposable probe |
| `docs/07-agent/CURRENT_STATE.md:18` frontend claims still hold | **Re-verified**, four days later |
| Any backend, OCR, storage, auth or API behaviour works | **No** — nothing exists |
| Any thesis feature is verified | **No** |

## 5. Limitations

- Mock data only; the "upload → OCR → correction → export" path was not executed.
- No browser automation, so client-side hydration, forms and accessibility were not checked.
- No CI; these commands ran locally and are reproducible only by re-running them.
- The probe database was destroyed; it is not a project environment.
