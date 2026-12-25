# SmartOCR Backend: modular monolith (development version)

**Status (2026-12-25):** the HTTP API that the frontend needs runs on a
developer's computer (`DEC-33`). It is AI-drafted, **not reviewed by the owner or
by Kimheang**, and must not be deployed. Three parts are development stand-ins:

| Part | Now | Replaced by |
|---|---|---|
| Sign-in | Email and password in our database | The OIDC login (`D4`, Kimheang) |
| OCR | A placeholder that **does not read documents**; every text says so | The dots.ocr adapter and page renderer (Kimheang) |
| File storage | A folder on this computer | The R2 adapter (`B-11`) |
| Email | Codes are printed in the API terminal | A mail service |

`APP_ENV=production` refuses to start with any of them. Details and the list of
limits: `docs/09-implementation/backend/API2-frontend-contract-2026-12-25.md`.

## Run it

You need PostgreSQL 16 with an empty database, and **three terminals that stay
open**: API, worker and frontend. If you start one program in another program's
terminal, the first one has stopped, and the login page then says "Can't reach
the SmartOCR API".

**Once.** From `backend/`. The first line is for a `.venv` that has no pip.

```bash
.venv/bin/python -m ensurepip
.venv/bin/python -m pip install "uvicorn>=0.38,<1" "httpx>=0.28,<1"
```

If the database does not exist and your PostgreSQL has no `createdb`, connect to
the `postgres` database with any client and run `CREATE DATABASE smartocr;`.

**In every backend terminal,** first set these. Change the user and port to yours.

```bash
export DATABASE_URL=postgresql+psycopg2://smartocr@localhost:5433/smartocr
export APP_ENV=development DEVELOPMENT_LOGIN=true DEVELOPMENT_OCR_ENGINE=true
export STORAGE_DIR="$HOME/smartocr-files" FRONTEND_ORIGINS=http://localhost:3000
```

Create or update the tables. Do this again after every update of the code:

```bash
.venv/bin/alembic upgrade head
```

Add the demo data (once; choose your own password):

```bash
SEED_PASSWORD=choose-one .venv/bin/python -m scripts.seed_demo
```

Terminal 1, the API:

```bash
.venv/bin/uvicorn --factory app.main:create_app --port 8000
```

Terminal 2, the worker:

```bash
.venv/bin/python -m worker.main
```

Terminal 3, the frontend, from `frontend/`. The first line is needed once, and
again when `package.json` changes.

```bash
npx --yes pnpm@11.9.0 install --frozen-lockfile
NEXT_PUBLIC_SMARTOCR_API_BASE_URL=http://localhost:8000 node_modules/.bin/next dev -p 3000
```

The seed creates `demo@smartocr.local` (workspace owner) and `admin@smartocr.local`
(platform administrator) with the password you chose. Interactive route list:
<http://localhost:8000/docs>.

Without the address the frontend shows its own sample data. Open it as
`http://localhost:3000`, not `127.0.0.1`: the session cookie belongs to one name.

One FastAPI application owns the HTTP API. Business logic is organized into
modules inside the same process and the same PostgreSQL database. No
microservices.

```text
backend/
├── app/
│   ├── api/          # FastAPI routers, request/response wiring (Kimheang; drafts pending his review)
│   ├── core/         # settings, security, logging, DB session setup (shared)
│   ├── modules/      # business modules — see table below
│   └── shared/       # cross-module contracts, utils, base classes
├── worker/           # separate OCR worker entrypoint (see worker/README.md)
├── alembic/          # database migrations (Ladychka)
└── tests/            # pytest suites
```

## Planned module responsibilities and ownership

| Module | Responsibility | Owner |
|---|---|---|
| `auth` | Authentication, OIDC, RBAC, sessions, API-key verification | Kimheang |
| `users` | Users, accounts, memberships | Kimheang |
| `documents` | Document CRUD, metadata, private storage coordination | Ladychka |
| `ocr` | Job submission, status, text results, retries | Ladychka |
| `classification` | Document type classification | Kimheang |
| `extraction` | Structured field extraction | Kimheang |
| `ai_assistant` | Optional Q&A, summarization, translation | Kimheang |
| `reports` | Reporting, dashboard, export | Kimheang |
| `developer_api` | API keys, quotas, usage, developer access | Kimheang |

Full issue-level requirements: [docs/BACKEND_WORKSTREAMS.md](../docs/BACKEND_WORKSTREAMS.md).

## Planned per-module layout

Once a module is implemented, it should follow this internal contract so the
team can navigate consistently:

```text
modules/<module_name>/
├── router.py       # HTTP wiring only (owned by Kimheang)
├── service.py      # business rules
├── repository.py   # persistence queries (owned by Ladychka)
├── models.py       # SQLAlchemy models
├── schemas.py      # Pydantic request/response schemas
├── permissions.py  # authorization rules for this module
└── tests/
```

## Module boundary rules

- A module never calls another module's repository directly; it goes through
  that module's service, which enforces authorization.
- Authorization is enforced at service/repository boundaries (defense in
  depth), never only in the router.
- One PostgreSQL database initially; ownership is enforced in application
  logic. Schema migrations only via Alembic.
- Cross-module shared code lives in `shared/`, never duplicated per module.
- New public API routes and security policies require Kimheang's review
  (see root AGENTS.md team rules).
