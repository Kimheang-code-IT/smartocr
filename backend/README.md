# SmartOCR Backend — Modular Monolith (structure prepared, NOT implemented)

**Status: Proposed.** This tree documents the planned module boundaries for the
team. **No backend code exists yet** — directories contain only this planning
documentation. Do not describe any module as implemented until real, tested
code lands in it.

One FastAPI application owns the HTTP API. Business logic is organized into
modules inside the same process and the same PostgreSQL database. No
microservices.

```text
backend/
├── app/
│   ├── api/          # FastAPI routers, request/response wiring (Kimheang)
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
