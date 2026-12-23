# B05-S2: Unit of Work (implementation record)

| Field | Value |
|---|---|
| ID | B05-S2 (B05 plan §3.4, `B05-repository-contracts-2026-12-07.md`) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-20`; student line-by-line review pending |
| Issue | #50 (DB/service), #49 foundation. Issue text not re-read (`B-01`) |
| Branch | `feature/49-backend-foundation` |
| Design | **Proposed**, provisional. `B-05` (Kimheang's review) and `B-09` (supervisor) open |
| Implementation | **Implemented** 2026-12-14 |
| Verification | **Passed for stated tests**: 12 unit + 6 PostgreSQL; full suite 260 passed (`evidence-index/2026-12-14-B05-S2-pytest.md`) |

## 1. Problem

Services need one clear transaction boundary per business operation. B02's `session_scope` already commits, rolls back and closes, but nothing stopped a service from opening a second, nested transaction (a hidden inner commit) or from using a session after it closed.

## 2. Design (as implemented)

`backend/app/db/uow.py`:

| Element | Behaviour | Why |
|---|---|---|
| `UnitOfWork(session_factory)` | Context manager. `__enter__` opens a session through B02's `session_scope`, and `__exit__` delegates to it | B02's tested semantics stay the **only** transaction semantics (plan §3.4); nothing is re-implemented |
| `uow.session` | Available only inside `with`; otherwise `UnitOfWorkError` | No use of a closed session (DetachedInstance/lazy-load bugs) |
| Single-use | Entering the same instance twice raises `UnitOfWorkError`, and no second session is opened | One unit of work per service call |
| No nesting | A `ContextVar` flag; entering while another unit is active **in the same thread/task** raises `UnitOfWorkError`. The outer block then rolls back because the error propagates | Plan rule "a service may not open a second UoW inside the first"; prevents split commits |
| Flag reset | The `ContextVar` token is reset in `finally`, including after a commit failure | A failure must not poison later calls |
| `UnitOfWorkError(RuntimeError)` | Misuse error, **not** a `DomainError` | A programming bug, never a 4xx |
| `unit_of_work_factory(session_factory)` / `UnitOfWorkFactory` | Returns a callable producing a fresh UoW | Services receive the factory, not a shared instance |

**Sagas** (`finalize_upload`, `purge_items`): two *sequential* units of work with a durable intermediate record, never nested. Test `S2-DB-05` shows that step 1 stays committed when step 2 fails.

**Rejected alternatives** (unchanged from the plan): a request-scoped middleware session, commits inside repositories, a FastAPI dependency that commits.

## 3. Tests

| ID | Scenario | Type |
|---|---|---|
| S2-01 | Clean exit → `commit`, `close` (once each, in order) | unit |
| S2-02 | Exception → `rollback`, `close`; the same exception object propagates | unit |
| S2-03 | `DomainError` (`ValidationFailed`) also rolls back | unit |
| S2-04 | `KeyboardInterrupt` rolls back | unit |
| S2-05 | `session` unavailable before and after the block | unit |
| S2-06 | Single-use; no second session opened | unit |
| S2-07 | Nesting refused; inner factory never called; outer rolled back | unit |
| S2-08 | Flag reset after ok / error / refused-nesting exits | unit |
| S2-09 | Commit failure → `rollback`, `close`, propagates; flag reset | unit |
| S2-10 | A unit of work in another thread is independent | unit |
| S2-11 | Factory returns fresh instances | unit |
| S2-12 | `UnitOfWorkError` is not a `DomainError` | unit |
| S2-DB-01 | Commit persists a row | PostgreSQL |
| S2-DB-02 | Exception after two writes leaves no row | PostgreSQL |
| S2-DB-03 | Refused nesting discards the outer write | PostgreSQL |
| S2-DB-04 | Connection returned to the pool after success and after failure | PostgreSQL |
| S2-DB-05 | Sequential units are independent (saga step 1 durable) | PostgreSQL |
| S2-DB-06 | Unique violation rolls back the whole unit | PostgreSQL |

`tests/test_db_guard.py` (T-B04-31) now also asserts that `test_b05_s2_uow_db` is marked `db` and `test_b05_s2_uow` is not.

## 4. Limitations

- Nesting detection is per thread/asyncio task. A service that hands work to *another* thread inside a unit of work is not detected (no such code exists).
- A COMMIT-time failure on real PostgreSQL (for example a deferred constraint) is covered only by the fake-session test `S2-09`; no deferrable constraint exists in the schema yet.
- Async sessions are not supported. The engine is sync by B02 design, and the async question is still open with Kimheang (`B-06`).
- No service uses the unit of work yet. That starts in S5.

## 5. Defence questions (for the student)

1. Why does the service own the unit of work, and not the router or the repository?
2. What exact bug does refusing nesting prevent? Describe the partial-commit scenario.
3. Why a `ContextVar` and not a module-level boolean?
4. Why is the class single-use?
5. In a saga, why are the two steps separate transactions, and what makes step 2 safe to retry?

## 6. Change history

| Date | Change |
|---|---|
| 2026-12-14 | Implemented and verified (AI-drafted, `DEC-20`) |
