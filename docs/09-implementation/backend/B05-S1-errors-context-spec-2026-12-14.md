# B05-S1: Typed domain errors and tenant context (spec and implementation record)

| Field | Value |
|---|---|
| ID | B05-S1 (first slice of B05, `B05-repository-contracts-2026-12-07.md` §3.1–§3.2) |
| Owner | Un Vongvechika (@Ladychka) |
| Author of the code | **AI-drafted** (Claude Code) under `DEC-20`, which amends the original "student writes" plan of `DEC-19`. The student reviews it line by line |
| AI role | Wrote this spec, the acceptance tests and (after `DEC-20`) the implementation; ran the verification; keeps the records |
| Issue | #50 (DB/service workstream), #49 foundation. Issue text not re-read this session (`B-01`) |
| Branch | `feature/49-backend-foundation` |
| Design status | **Proposed**. Provisional under `DEC-19`; Kimheang's review (`B-05`) is still required before merge |
| Implementation status | **Implemented** 2026-12-14 (AI-drafted; student review pending) |
| Verification | **Passed for stated tests**: 38/38 S1 cases; full suite 242 passed on disposable PostgreSQL 16.13 (`evidence-index/2026-12-14-B05-S1-pytest.md`) |

---

## 1. Why this slice comes first

Every repository and service in B05 needs two things:

1. **Who is asking, and for which account.** That is `ActorContext`, plus the narrower `Scope` that repositories receive.
2. **A typed way to say "no".** That is the `DomainError` family. Services raise these and never return `None`/`False` to mean failure (A02 §5).

Neither needs a database or any of Kimheang's decisions, so this slice can be built, tested and defended now.

## 2. Files you will create

| File | Contains |
|---|---|
| `backend/app/shared/errors.py` | `DomainError`, `PermissionDenied`, `ResourceNotFound`, `ValidationFailed`, `Conflict` |
| `backend/app/shared/context.py` | `ContextError`, `Scope`, `ActorContext` |

Start each file with a module docstring stating: what it is, the plan reference (B05 §3.1/§3.2), that it is **provisional** (`B-05` open), and that it is student-written. Follow the style of `app/shared/pagination.py`: `from __future__ import annotations`, small frozen dataclasses, and validation in `__post_init__`.

Also update the docstring in `app/shared/__init__.py`. It currently says the error/context registries are "NOT here".

## 3. `errors.py`: required behaviour

| Rule | Test |
|---|---|
| `DomainError` subclasses `Exception`; the four classes subclass `DomainError` | S1-01 |
| Each class has a class-level `code` string, non-empty and distinct. Suggested: `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT`. These are **internal** identifiers; the API's wire codes are Kimheang's (`F-A02-01/02`) | S1-02 |
| `DomainError(...)` itself cannot be instantiated (raises `TypeError`) | S1-03 |
| Constructor `(message, *, details=None)`; keeps `.message`, and `str(err) == message` | S1-04 |
| `.details` defaults to empty, is **read-only**, and is a **copy** of what the caller passed | S1-05, S1-06 |
| `ResourceNotFound(resource)` takes a resource *name* such as `"document"`, stores `.resource`, and builds a message containing it. It never takes or shows an id | S1-07 |
| All of them can be caught as `DomainError`, and `.code` is reachable on the instance | S1-08 |

**Not in this slice (deliberately):** `AuthenticationRequired` and `QuotaExceeded` (route layer / Kimheang's policy), `PayloadTooLarge`/`UnsupportedMediaType` (intake already has its own errors; mapping waits on the contract), and any HTTP status number (the route layer maps errors to HTTP, not this module).

**Hints (look these up; don't copy code):**
- `typing.ClassVar[str]` for a class attribute that isn't an instance field.
- `types.MappingProxyType`: a read-only view. Ask yourself what it is a view *of* if you want a copy (S1-06).
- Inside `__init__`, `type(self) is DomainError` tells the base class apart from a subclass.
- Call `super().__init__(message)` so `str(err)` works.

## 4. `context.py`: required behaviour

### 4.1 `ActorContext` (frozen, slots)

Fields, in this order: `account_id: UUID`, `user_id: UUID | None`, `role: str`, `auth_method: Literal["oidc_session", "api_key"]`, `scopes: frozenset[str]`, `request_id: str`, `api_key_id: UUID | None`. **No defaults at all**: the plan forbids an optional or default actor (AC-B05-01).

| Rule | Test |
|---|---|
| Immutable after construction | S1-21 |
| `account_id` must be a `uuid.UUID` (a string that *looks* like one is rejected) | S1-23 |
| `auth_method` is exactly one of the two literals | S1-24 |
| `oidc_session` requires a `user_id` UUID and `api_key_id is None` | S1-25 |
| `api_key` requires an `api_key_id` UUID and `user_id is None` | S1-26 |
| `role` is a non-blank string. Its **vocabulary is not checked**, because Q14/D1 are open | S1-27, S1-28 |
| `scopes` is a `frozenset` whose members are all `str` | S1-29 |
| `request_id` is a non-empty string. It is for logs only and never an authorization input | S1-30 |
| Method `scope()` returns `Scope(account_id=self.account_id)` | S1-22 |
| Every violation raises `ContextError` | all of the above |

### 4.2 `Scope` (frozen, slots)

Single field `account_id: UUID`, validated the same way (S1-10 to S1-12). Repositories will receive a `Scope`, **never** a bare `account_id` (AC-B05-02). That is why it is a separate type.

### 4.3 `ContextError`

Subclass `ValueError`, **not** `DomainError` (S1-31). A malformed context is a bug in whoever built it (the route layer), not a business outcome to show a user.

## 5. How to work and run

```sh
cd backend
.venv/bin/python -m pytest -q tests/test_b05_s1_errors_context.py   # your slice
.venv/bin/python -m pytest -q -m "not db"                            # nothing else broke
```

Until both files exist, the test module fails at import. That is expected. Work rule by rule: make one group of tests pass, then move to the next. **Do not edit the test file to make it pass.** If you think a test is wrong, say so and we'll discuss and record the change.

When everything is green, tell me. I'll then:
1. review your code line by line (correctness, style, plan compliance) and send you findings, not rewritten code;
2. run the no-DB suite and the full PostgreSQL suite;
3. write the evidence and implementation records, and make the commit under your identity, with the AI's part (spec, tests, review) stated in the message.

## 6. Defence questions (answer these yourself, in your own words)

1. Why does `ResourceNotFound` never include the id, and why is "belongs to another account" reported as *not found* rather than *forbidden*?
2. Why do repositories take a `Scope` instead of an `account_id: UUID` argument, when both hold the same value?
3. Why is `ContextError` a `ValueError` and not a `DomainError`?
4. Why is the role vocabulary not validated here? What would go wrong if you hard-coded `{"admin", "member"}` today?
5. Why must `details` be copied *and* read-only? Give a concrete bug each one prevents.
6. Why is `DomainError` itself not instantiable?

## 7. Actual implementation (2026-12-14, `DEC-20`)

| File | What it does |
|---|---|
| `backend/app/shared/errors.py` | `DomainError` (blocks direct use via `type(self) is DomainError` → `TypeError`; `details` = `MappingProxyType(dict(details or {}))`, which is a read-only *copy*). Subclasses with internal codes: `PermissionDenied` `FORBIDDEN`, `ResourceNotFound` `NOT_FOUND` (takes a resource **name**, message `"<resource> not found"`), `ValidationFailed` `VALIDATION_FAILED`, `Conflict` `CONFLICT` |
| `backend/app/shared/context.py` | `ContextError(ValueError)`; helper `_require_uuid` (rejects UUID-shaped strings); frozen/slotted `Scope(account_id)`; frozen/slotted `ActorContext` with the seven fields of §4.1, validated in `__post_init__` in this order: account → auth method + its id pairing → role → scopes → request id; `scope()` |
| `backend/app/shared/__init__.py` | Docstring updated: the package now holds the S1 contracts |

Behaviour matches §3 and §4 with no deviation. The spec was not changed to fit the code. Not done: no HTTP mapping (Kimheang's), no role or scope vocabulary (Q14/D1), no static type-check run (mypy is not a project tool yet, `B-06`).

**Review checklist for the student** (record the outcome here when done): read both files against §3/§4; answer the §6 questions; check that the `code` strings are acceptable internal names; check that rejecting UUID-shaped strings (`_require_uuid`) is what you want.

## 8. Change history

| Date | Change |
|---|---|
| 2026-12-14 | Spec and acceptance tests written (AI); commit `ba3c5f6`. The tests were checked to be satisfiable against a throwaway implementation outside the repository, which was then deleted and not provided. 38 cases |
| 2026-12-14 | Owner chose not to write the code (`DEC-20`). Implementation AI-drafted; §7 added; tests unchanged and passing |
