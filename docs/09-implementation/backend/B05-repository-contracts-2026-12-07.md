# B05 — Typed repository contracts, domain errors and Unit of Work: PLAN

## 1. Identification

| Field | Value |
|---|---|
| Record ID | B05 (plan) |
| Title | Service/repository contracts, typed domain errors and transaction boundary |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-07 |
| Issue / requirement | #49, #50, #52–#55 — issue text **UNVERIFIED** |
| Phase / week | P4 Week 9 (can design before B03, per V2 §5) |
| Status (design) | **Proposed** |
| Status (implementation) | **Not started** |
| Status (verification) | **Not run** |
| Branch / commit / PR | `feature/49-backend-foundation`; locally committed 2026-12-08 as `e1e1d44` (C9 checkpoint, plan only); no PR, not pushed |
| Reviewer | **Pending:** Kimheang (A02 Q1–Q20, `B-05`) |

**Scope:** the Python-level contracts that services and repositories will obey, the internal error taxonomy, and the one transaction boundary. They are designed now so that B03 models land against a stable interface instead of being retrofitted.
**Non-scope:** HTTP routes, Pydantic request/response schemas, authentication, SQL queries, concrete repositories.

---

## 2. Context

- `backend/README.md:58-64`: a module never calls another module's repository; services enforce authorization; repositories never commit.
- A02 §4 (`ActorContext`), §5 (typed errors), §11 (boundary rules) are the source. They are **drafts awaiting Kimheang** (`B-05`), so this plan repeats them as proposals, not as agreed contracts.
- B02 provides `session_scope()`; this plan decides who calls it.

---

## 3. Proposed contracts

### 3.1 Value objects (`app/shared/context.py`)

```python
@dataclass(frozen=True, slots=True)
class ActorContext:
    account_id: UUID
    user_id: UUID | None          # None only for API-key calls
    role: str                     # vocabulary OPEN (Q14/D1)
    auth_method: Literal["oidc_session", "api_key"]
    scopes: frozenset[str]
    request_id: str
    api_key_id: UUID | None

@dataclass(frozen=True, slots=True)
class Scope:
    account_id: UUID
    # query filters are added by each repository, never by the caller
```

Rules:

1. The route layer constructs `ActorContext` only from verified credentials (Kimheang).
2. Every service method takes it; there is no default and no `Optional`.
3. Repositories receive `Scope`, never a raw `account_id` argument. A raw id filter is the bug class `E05` exists to prevent.
4. `request_id` is for logs and the error envelope; it is never an authorization input.

### 3.2 Typed domain errors (`app/shared/errors.py`)

A single hierarchy; the route layer maps it to HTTP. Services never return `False`/`None` to mean failure (A02 §5).

| Class | Proposed code | HTTP | Notes |
|---|---|---|---|
| `DomainError` | — | 500 | base, never raised directly |
| `AuthenticationRequired` | `UNAUTHENTICATED` | 401 | route layer raises it |
| `PermissionDenied` | `FORBIDDEN` | 403 | role/scope denies |
| `ResourceNotFound` | `NOT_FOUND` | 404 | also used for "other account's row" so existence does not leak |
| `ValidationFailed` | `VALIDATION_FAILED` | 422 | field-level errors carried in `details` |
| `Conflict` | `CONFLICT` | 409 | duplicate name, folder cycle, stale version, duplicate intent |
| `UnsupportedMediaType` | `UNSUPPORTED_MEDIA_TYPE` | 415 | content sniffing |
| `PayloadTooLarge` | `PAYLOAD_TOO_LARGE` | 413 | size/page/decompression |
| `QuotaExceeded` | `QUOTA_EXCEEDED` | 429 | Kimheang's policy decision |
| `StorageUnavailable` | `STORAGE_UNAVAILABLE` | 503 | R2 failures |
| `NotImplementedInScope` | `NOT_IMPLEMENTED` | 501 | explicitly out of approved scope |

`F-A02-01`/`F-A02-02` (two error vocabularies) are **not** resolved here: the UI code mapping belongs to Kimheang's adapter layer. The class names above are Python identifiers; the wire codes stay in one registry once Kimheang chooses it.

### 3.3 Repository protocols (`modules/<module>/repository.py`)

Use `typing.Protocol` so concrete classes stay simple and tests can use fakes.

```python
class DocumentRepository(Protocol):
    def add(self, scope: Scope, data: NewDocument) -> DocumentRecord: ...
    def get(self, scope: Scope, document_id: UUID) -> DocumentRecord | None: ...
    def list(self, scope: Scope, page: PageRequest, filters: DocumentFilters) -> Page[DocumentRecord]: ...
    def update(self, scope: Scope, document_id: UUID, expected_version: int, changes: DocumentChanges) -> DocumentRecord: ...
    def trash(self, scope: Scope, document_id: UUID) -> None: ...
```

Rules:

1. **No repository method calls `commit()` or `rollback()`.** B02's `session_scope` owns that boundary; a hidden commit would break multi-step writes such as purge + `object_deletions`.
2. Query and mutation methods are separate; no method returns a partially loaded ORM entity outside the service.
3. A mutation that can lose a concurrent edit takes `expected_version` and raises `Conflict` when it does not match.
4. Methods return **records/DTOs**, or `None` for "not found in this scope". They do not perform authorization beyond tenant scoping; service-level ownership/permission checks remain.
5. Pagination is explicit: `PageRequest(page, page_size)` with a bounded page size and a stable `ORDER BY` that includes a tiebreaker id. Offset pagination is acceptable for the MVP; `Page` exposes `items, page, page_size, total, total_pages` (`frontend/lib/types.ts:174-180`).

### 3.4 Unit of Work (`app/db/uow.py`)

```python
class UnitOfWork:
    def __init__(self, session_factory): ...
    def __enter__(self) -> "UnitOfWork": ...   # creates the session
    def __exit__(self, exc_type, exc, tb): ... # commit or rollback, always close
```

- The **service**, not the router and not the repository, owns the UoW.
- One UoW per service call, except the two documented sagas (`finalize_upload`, `purge_items`), which span a remote call and must be split into two transactions with a durable intermediate record.
- A service may not open a second UoW inside the first (no nested transactions in the MVP).
- The UoW is a thin wrapper over `session_scope`, so B02's tested semantics are the only semantics.

Alternatives rejected: request-scoped middleware session (hides the boundary), repository-level commit (hidden multi-step writes), FastAPI dependency that commits (couples the data layer to the HTTP framework, which is Kimheang's).

### 3.5 Service skeleton

Each business module gets `service.py` with a constructor taking its repositories and the UoW factory. No service imports another module's repository; cross-module work goes through the other module's service (`backend/README.md:58`).

---

## 4. Acceptance criteria (for later implementation)

| ID | Criterion |
|---|---|
| AC-B05-01 | Services take `ActorContext`; no default/optional variant exists |
| AC-B05-02 | Repositories take `Scope`; grep shows no raw `account_id` filter in repository signatures |
| AC-B05-03 | No `commit()`/`rollback()` outside `app/db/session.py` and `app/db/uow.py` |
| AC-B05-04 | Every domain failure raises a typed error from §3.2 |
| AC-B05-05 | Pagination is bounded and stably ordered |
| AC-B05-06 | A repository cannot be imported by another module's repository |

## 5. Contract test matrix (not run)

Fake-repository tests can run **before** B03; integration tests need B03 models.

| ID | Scenario | Type | Needs B03? |
|---|---|---|---|
| T-B05-01 | Service success returns the expected DTO | unit (fake repo) | No |
| T-B05-02 | Missing resource raises `ResourceNotFound` | unit | No |
| T-B05-03 | Row in another account raises `ResourceNotFound` (indistinguishable from absent) | unit | No |
| T-B05-04 | Stale `expected_version` raises `Conflict` | unit | No |
| T-B05-05 | Exception propagates after rollback; no partial row | integration | Yes |
| T-B05-06 | Duplicate idempotency key returns the original result, not a new row | integration | Yes |
| T-B05-07 | Page size above the bound is rejected or clamped | unit | No |
| T-B05-08 | No repository import crosses module boundaries | static check | No |

## 6. Open dependencies

- **`B-05`**: A02 Q1–Q20 unanswered. `role` vocabulary (Q14), pagination defaults (Q6 area), idempotency header (Q7) and error-registry choice (Q2) directly change these signatures.
- **`B-04`**: concrete repository return records are model-shaped; they will follow B03.
- **`R-07`**: `expected_version` requires a frontend contract change (F-A02-03), owned by Kimheang.
- **`F-A02-01/02`**: wire error codes are Kimheang's; this plan only fixes the internal taxonomy.

## 7. Next action

1. Kimheang reviews A02 §4–§11 and this §3 (one review session should close most of `B-05`).
2. After that, the contracts + `UnitOfWork` can be implemented and unit-tested with fakes without waiting for B03.
3. Integration tests wait for B03/B04.

No code, route or migration was created, and no A02 question was answered by assumption.
