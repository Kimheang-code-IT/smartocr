# Development Log — 2026-12-08 (eighth session) — B04-R01 implementation

| Field | Value |
|---|---|
| Task | **B04-R01** — destructive test-fixture safety (`DEF-B04-01`), remediation item 1 of `FOUNDATION_REVIEW-2026-12-08.md` §5 |
| Mode | Execution session (owner's "Continue Implementation V2.0" instruction); no mentoring loop |
| Authorization | `DEC-12` recorded first: owner amends the seventh-session "student-authored" direction for this slice; implementation AI-assisted by the agent, explicitly attributed. `B-09` (supervisor confirmation) **remains open**; nothing is approved; no push, PR or merge |
| Specification | `backend/B04-R01-fixture-safety-spec-2026-12-08.md` (frozen rev. 2, commit `88ddab1`) — followed as written; deviations listed below |
| Result | Guard implemented, 33 unit tests green without a database; refusal runs A/B and the happy run executed on a marked disposable PostgreSQL 16.13 (58 passed); evidence recorded; `DEF-B04-01` remediation verified |

## What was implemented

| File | Content |
|---|---|
| `backend/tests/db_guard.py` | Frozen §6.1 constants; `DisposableTarget` (frozen+slots); `ProvisioningMarkers`/`ServerIdentity`/`CatalogSnapshot` reader dataclasses; `UnsafeTestDatabaseError` (reason + masked target + §6.3 message contract, `authorization_missing` text verbatim); `authorize()` = L1+L2 pure (order: flag → parse → driver → deny-list → pattern); `verify_identity()` = L0+L3 read-only on one connection with injectable readers (order: marker → identity/redirect → recovery → loopback/role → schemas → tables → objects → extensions); masked rendering with query-parameter redaction |
| `backend/tests/test_db_guard.py` | `T-B04-26a…r` as 33 unit tests (see below) |
| `backend/tests/conftest.py` | Guard call in the `database_url` choke point (skip preserved; `pytest.fail(..., pytrace=False)` on refusal); `validated` flags guarding both teardowns (`migrated_engine`, `probe_table`); `sqlalchemy.url` binding assertion in `alembic_config` |
| `backend/tests/README.md` | Replaced the stale "structure prepared, NOT implemented" text with the actual suites and the two-variable disposable-only run policy |
| `docs/09-implementation/evidence-index/2026-12-08-B04-R01-pytest.md` | §8 evidence: environment, provisioning commands, refusal A, refusal B, happy run, post-checks, cleanup, limitations |

## Deviations from the spec sketches (deliberate; student review required)

1. **`DisposableTarget.host: str | None`, `port: int | None`** — the §6.1 sketch typed both `str`/`int`, but `make_url` yields `None` for an omitted port and for unix-socket URLs (verified by probe). Honest typing was chosen over fabricating `5432`/`"localhost"`; no frozen constant or reason code is affected.
2. **Third injectable reader `identity`** — §6.1 sketches `settings` and `catalog` injectables only, but §7 requires injected identity (`T-B04-26g`), recovery (`26h`), server address (`26p`) and role (`26q`). A third injectable (`identity_reader`) covers the topology facts; the default readers remain read-only `SELECT`s.
3. **Remote opt-in compared as `= yes`** — the §6.2 sketch's `bool(os.environ.get("SMARTOCR_TEST_ALLOW_REMOTE_SERVER"))` would treat a value of `no` as an opt-in; §5.2/§5.5 and `AC-R01-11` say the opt-in is `SMARTOCR_TEST_ALLOW_REMOTE_SERVER=yes`. The stricter (spec-semantic) form was implemented in `conftest._env_flag`.
4. **Query-parameter credential redaction** — verified by probe that `render_as_string(hide_password=True)` masks `url.password` but *not* query values; the owner's V2.0 instruction explicitly required sensitive query parameters to be covered. `_masked_url` redacts `password`/`passfile`/`sslpassword`/`sslpasswordfile` values before rendering (the masked query value is `***`). No new reason code was invented (§6.4 vocabulary unchanged).
5. **Fixture bodies extracted into module functions** (`conftest._resolve_database_url`, `conftest._build_alembic_config`) — pytest 9 rejects direct fixture calls, so unit tests for the wiring (`T-B04-26a` wired case, `T-B04-26i`, `T-B04-26r`) call the helpers; the fixtures are one-line delegations and remain the only suite entry points. The choke point is unchanged.
6. **Tests beyond the required a–r**: L1-before-L2 ordering, deny-list-wins ordering, immutability (`frozen`/`slots`), refusal-vocabulary completeness (all 15 §6.4 codes construct and end with `No operation was performed.`), query-param redaction, and the percent-escape round-trip. All are inside the §7 intent ("verify validation ordering", "target immutability", "credential redaction").

## Tests executed (all observed; no result copied from anywhere)

| Command | Result |
|---|---|
| `python -m pytest tests/test_db_guard.py -q` | **33 passed** (no database) |
| `python -m pytest -q` (no env vars) | **35 passed, 23 skipped** — skip message unchanged |
| Refusal run A: URL set, flag unset → `pytest tests/test_migrations.py -q` | **4 errors, exit 1**, all `authorization_missing`; target untouched (0 tables/objects) |
| Refusal run B: no-marker DB, flag `yes` | **4 errors, exit 1**, all `provisioning_marker_missing`; target untouched |
| Happy run: marked DB, both variables → `python -m pytest -q` | **58 passed, exit 0**; post-run: only `alembic_version` remains (pre-existing `downgrade base` behaviour), marker still `yes` |
| First unit-test iteration | 27/33 → fixed three test-side defects (credential-less masked-form assertion; pytest 9 direct-fixture-call prohibition; Python 3.13 frozen+slots `TypeError` for unknown attributes) and the ConfigParser `%` round-trip assertion |

Defects found during the run (recorded honestly): the initial provisioning attempt put `CREATE DATABASE` in one transaction block with the `ALTER DATABASE` statements — corrected with separate `-c` flags before any test ran.

## What was deliberately NOT done

- No push, PR, merge, branch switch; no CI wiring (Kimheang, `B-08`); no `.env.example` change (team-owned); no change to `0001`–`0003`, models, `app/` code, `alembic/env.py` semantics, or the frozen specification; shared `smartocr/AGENTS.md` read-only; `frontend/.smoke.log` left untracked.
- No claim that `B-09` is resolved: the student's line-by-line review and defense of `db_guard.py`/`conftest.py` remain outstanding and required.

## Verification limitations

Single PostgreSQL 16.13, single Python 3.13.5, Windows, no CI; the remote (non-loopback) branch of `AC-R01-11` is verified by injected-reader unit tests only — no non-loopback server was provisioned; `pg_toast_temp_*`/`pg_temp_*` schemas (absent on a fresh cluster) would be refused as unknown schemas, which is the specified fail-closed direction.

## Follow-up

Records updated (`PROGRESS.md`, `BLOCKERS_AND_DECISIONS.md` Part 3, `B04-verification-review`, `FOUNDATION_REVIEW`, `tests/README.md`); task-scoped commits created under `DEC-10`/C9 (hashes in `PROGRESS.md` §7 and the Part 3 log). Next eligible task: **B04-R02** (constraint-name verification, `DEF-B04-04`).
