# B04-R01 — Destructive test-fixture safety: remediation specification

## 1. Identification

| Field | Value |
|---|---|
| Record ID | B04-R01 |
| Title | Prevent destructive migration operations against an unintended database |
| Owner | Un Vongvechika (@Ladychka) — **implementation is student-authored** |
| Date | 2026-12-08 (specification) |
| Remediates | `DEF-B04-01` (`backend/B04-verification-review-2026-12-08.md`); remediation item 1 of `backend/FOUNDATION_REVIEW-2026-12-08.md` §5 |
| Issue / requirement | #50 database tests — issue text **UNVERIFIED** (`B-01`) |
| Status (design) | **Proposed** — this specification, **revised 2026-12-08 (second pass)** after the owner's safety review: independently provisioned marker, isolated-instance policy, schema/object rejection, target binding and restricted-credential rules |
| Status (implementation) | **Not started** — deliberately: see §2 |
| Status (verification) | **Not run** — no test has been written or executed for this remediation |
| Branch / commit / PR | `feature/49-backend-foundation`, local; spec committed under C9, no push |
| Reviewers | Student self-review mandatory; Kimheang consulted only if CI wiring changes (`B-08`); supervisor for `B-09` |

## 2. Authorization boundary — why this is a specification, not a fix

Checked before writing anything: **`B-09` remains open.** The register records supervisor confirmation as absent; `DEC-08` authorised the existing B01/B02 files and `DEC-09` the existing B03/B04 draft — neither covers **new** test-infrastructure code. The workspace owner's instruction for this slice is therefore:

> provide the implementation guidance and review student-authored changes within the permitted scope rather than autonomously implementing the fix.

So this record is the guidance. The student writes the code; the agent reviews the diff against §12. Nothing in this record may be presented as implemented or verified until the student's work exists and §8's evidence is recorded.

## 3. Current behaviour and hazard map (read from Git, `4f5ac7a`)

`backend/tests/conftest.py` today:

| Line(s) | Operation | Destructive? |
|---|---|---|
| `:30-36` | reads `SMARTOCR_TEST_DATABASE_URL`; **skips** if unset | no |
| `:91` | `command.downgrade(alembic_config, "base")` — **setup**, before every DB test | **yes — drops all 11 tables + `alembic_version`** |
| `:92` | `command.upgrade(alembic_config, "head")` | yes (creates) |
| `:98` | `command.downgrade(alembic_config, "base")` — **teardown**, unconditional in `finally` | **yes** |
| `:56-65` | `_b02_probe` `CREATE TABLE` / `DELETE` | yes (mild) |
| `:70-71` | `_b02_probe` `DROP TABLE` — unconditional in `finally` | yes (mild) |

Facts from the same inspection:

- The **only** gate today is the variable being non-empty. Whatever database the URL names is wiped, twice per test.
- No opt-in flag exists; `git grep` shows `SMARTOCR_TEST_DATABASE_URL` is the only test variable; the tracked `.env.example` does not mention it.
- `alembic_config` (`:79`) always injects the URL programmatically, so `alembic/env.py`'s `DATABASE_URL` fallback is not used by tests. The guard must not disturb that "caller wins" behaviour (`alembic/env.py:24-27`).
- Evidence procedure (2026-12-07) used a loopback, `initdb -A trust`, disposable cluster. That procedure stays; the guard makes *other* targets impossible.

## 4. Requirements

| ID | Requirement |
|---|---|
| R01.1 | **Explicit disposable-test-database authorization.** Destructive runs require a second, deliberate environment variable in addition to the URL. Its value is never committed. |
| R01.2 | **Identity verification before any destructive operation.** The target's identity is confirmed by an **independently provisioned marker** plus server-side reads (database name, recovery state, listener address, schemas, catalog contents) — never from the URL string, a name or a table list alone |
| R01.3 | **Fail-closed.** A URL set without authorization is a *failure* of the run, never a skip and never a silent pass. Only the "no URL at all" case keeps today's explicit skip. |
| R01.4 | **Protection against dev/staging/production.** Opt-in flag + name pattern + protected denylist + provisioning marker + schema/object/extension checks + loopback policy, layered so no single heuristic is load-bearing |
| R01.5 | **No destructive setup or teardown when validation fails.** All validation precedes the first `downgrade`/`upgrade`; teardown is conditional on validation having succeeded in the same fixture instance. |
| R01.6 | **Credential safety.** No message, log or evidence file may echo the raw URL or password. |
| R01.7 | **Regression tests** prove every refusal path and the happy path (§7). |
| R01.8 | **Defined error messages** with a stable reason vocabulary (§6.4). |
| R01.9 | **Documentation and verification** per §8–§9. |
| R01.10 | **Independent provisioning marker.** The disposable database must carry a marker established at provisioning time by the operator (a database-level custom setting), never created, set or repaired by the test suite; its absence or wrong value is a refusal |
| R01.11 | **Isolated instance.** Tests run against a dedicated, loopback-bound disposable cluster on a non-default port, deleted after the run; a non-loopback server (CI service container) requires an additional explicit opt-in **and** a dedicated test role |
| R01.12 | **Restricted credentials.** The connection uses credentials that exist only on the disposable instance; no connection string copied from a real environment, no reused password; the suite never stores or generates credentials |

## 5. Proposed design

### 5.1 One choke point

All validation happens in the session-scoped `database_url` fixture. Every DB consumer (`engine` `:40`, `probe_table` `:49`, `alembic_config` `:75`, `migrated_engine` `:84`) depends on it, so one gate covers every destructive site, including the two `finally` teardowns.

### 5.2 Four independent layers (no single point of trust)

| Layer | Check | Fails with |
|---|---|---|
| **L0 — provisioning marker** | the database itself carries the custom setting `smartocr.test_disposable = yes`, set at provisioning time by the operator (with `smartocr.test_provisioned_at` recording when); the test suite never creates or sets it | `provisioning_marker_missing`, `provisioning_marker_invalid` |
| **L1 — explicit authorization** | `SMARTOCR_TEST_ALLOW_DESTRUCTIVE` present and equal to `yes` (case-insensitive); set only in the local or CI shell, never in any committed file | `authorization_missing` |
| **L2 — URL/name rules** | URL parses via `sqlalchemy.engine.make_url`; driver is `postgresql` or `postgresql+psycopg2`/`+psycopg`; database name matches the disposable pattern `^[a-z0-9_]+_test(?:_[a-z0-9_]+)?$`; name is not in the protected denylist | `unparsable_url`, `non_postgresql_url`, `database_name_not_disposable`, `database_name_protected` |
| **L3 — server-side identity and topology** | one read-only connection: marker value; `current_database()` equals the URL's database name; `pg_is_in_recovery()` is false; `inet_server_addr()` is loopback (`127.0.0.1`, `::1`) or NULL (unix socket) unless `SMARTOCR_TEST_ALLOW_REMOTE_SERVER=yes`; non-system schemas are absent; `public` contains only the known draft tables plus `alembic_version`/`_b02_probe`, with no unexpected views, materialized views or sequences; no extension beyond the default `plpgsql` | `database_redirect_detected`, `standby_database`, `non_loopback_server`, `unknown_schemas_present`, `unknown_tables_present`, `unexpected_objects_present`, `unexpected_extensions_present` |

**Why four layers (owner safety review, 2026-12-08).** A conforming name plus a plausible table list does **not** prove disposability: a copied or misconfigured URL can satisfy both. The marker (L0) is an independent, operator-established fact that no naming accident can produce, and the topology checks (L3) reject anything a shared environment would contain — unexpected schemas, views, extensions, a standby replica, a pooler redirect or a remote listener. A dangerous target must now be mis-named, mis-flagged, marker-set, schema-clean, loopback-exempted and role-exempted simultaneously. The historical `smartocr_b02_test`/`smartocr_b03_test` databases conform to the pattern; the pattern remains a floor, not the decision.

### 5.3 Ordering and teardown guard

1. Read URL. Unset → **skip unchanged** (today's documented behaviour, `:31-35`).
2. L1 → L2 (pure string work, no connection).
3. Open one read-only connection, run L0 + L3 (marker, identity, recovery, listener, schemas, objects, extensions), dispose it.
4. Only then return the **validated URL string**; `migrated_engine` proceeds to `downgrade/upgrade`.
5. In `migrated_engine`, set `validated = True` only after step 4 completes; the `finally` teardown (`:96-98`) runs its `downgrade` **only if** `validated` is True, and the same applies to `probe_table`'s `DROP`.

If validation raises, the fixture never yields, so no teardown can run; the explicit flag is still required so that a future reordering cannot reintroduce the hazard.

### 5.4 Failure behaviour

- `pytest.fail(message, pytrace=False)` — the run exits non-zero and the reason is visible in the summary (`addopts = "-ra"`).
- One log line per refusal with the reason code and the **masked** target.
- Nothing is created, dropped or truncated; the identity connection issues `SELECT`s only.

### 5.5 Isolated instance and credential policy

- **Preferred and default topology** (extends the documented 2026-12-07 procedure): a dedicated `initdb` cluster in a temporary data directory, listener bound to loopback only, a non-default port, `-A trust` so **no password exists to leak**, database created by the operator, cluster stopped and directory deleted after the run.
- The guard verifies the listener with `inet_server_addr()`: loopback or a unix socket passes; anything else fails with `non_loopback_server` unless `SMARTOCR_TEST_ALLOW_REMOTE_SERVER=yes` is also set. The remote opt-out exists for CI service containers (wiring owned by Kimheang, `B-08`).
- When the remote opt-out is used, the connection role must additionally be a **dedicated test role** whose name begins with `smartocr_test` (reason `test_role_not_dedicated`): a remote target is the case where a mistaken shared host does real damage, so the default `postgres` superuser is not acceptable there.
- Credentials: never copy a connection string from a real environment; if a password is used it must exist only on the disposable instance and never equal a real environment's password; the suite never stores, logs or generates credentials; evidence files never contain them.

### 5.6 Target binding

The validated string is the **only** value any downstream component may use:

1. `database_url` returns the validated string (it does not re-read the environment afterwards).
2. `alembic_config` sets `sqlalchemy.url` from that string and asserts the option is non-empty, so `alembic/env.py`'s `DATABASE_URL` fallback is unreachable during tests.
3. `migrated_engine` and every other fixture build their engines from the same fixture value.
4. Running the `alembic` CLI directly against `DATABASE_URL` for test purposes is prohibited; tests always go through the fixture.

## 6. Implementation guidance for the student

*(Guidance, not applied code. Keep the module import-free of application code; it is test infrastructure.)*

### 6.1 New module `backend/tests/db_guard.py`

```python
@dataclass(frozen=True, slots=True)
class DisposableTarget:
    database: str
    host: str
    port: int
    driver: str
    masked_url: str          # never contains the password

class UnsafeTestDatabaseError(RuntimeError):
    """reason: str; masked_target: str — message never echoes credentials."""

DISPOSABLE_NAME = re.compile(r"^[a-z0-9_]+_test(?:_[a-z0-9_]+)?$")
PROTECTED_NAMES = frozenset({
    "postgres", "template0", "template1",
    "smartocr", "smartocr_dev", "smartocr_staging", "smartocr_prod", "smartocr_production",
})
ALLOWED_TABLES = frozenset({  # the provisional draft, plus suite-owned helpers
    "accounts", "users", "roles", "role_permissions", "memberships",
    "folders", "documents", "document_pages",
    "ocr_jobs", "ocr_job_attempts", "page_results",
    "alembic_version", "_b02_probe",
})
PROVISIONING_MARKER = "smartocr.test_disposable"      # database-level setting, value must be "yes"
PROVISIONED_AT_MARKER = "smartocr.test_provisioned_at"
SYSTEM_SCHEMAS = frozenset({"pg_catalog", "information_schema", "pg_toast"})
ALLOWED_EXTENSIONS = frozenset({"plpgsql"})           # default extension; anything else is unexpected
DEDICATED_ROLE_PREFIX = "smartocr_test"                # required only for remote (non-loopback) servers

def authorize(raw_url: str, allow_flag: str | None) -> DisposableTarget:
    """L1 + L2. Pure: no connection. Raises UnsafeTestDatabaseError."""

def verify_identity(
    engine,
    target: DisposableTarget,
    *,
    allow_remote: bool = False,
    settings=settings_reader,   # injectable: marker + provisioned_at
    catalog=catalog_reader,     # injectable: schemas, tables, views, sequences, extensions
) -> None:
    """L0 + L3. Read-only queries only. Raises UnsafeTestDatabaseError."""
```

Notes:

- Build `masked_url` from `make_url(...)` components or `url.render_as_string(hide_password=True)`; never interpolate the raw string.
- `authorize` must reject `postgresql+asyncpg` (and anything else) with `non_postgresql_url` — this also closes half of `DEF-B02-01` at the test boundary.
- Give `verify_identity` an injectable catalog reader (`def verify_identity(engine, target, *, catalog=pg_catalog)`) so unit tests can feed a canned table set and the suite stays runnable without a database.

### 6.2 `conftest.py` wiring (changes only)

```python
@pytest.fixture(scope="session")
def database_url() -> str:
    raw = os.environ.get("SMARTOCR_TEST_DATABASE_URL", "").strip()
    if not raw:
        pytest.skip("SMARTOCR_TEST_DATABASE_URL is not set; ... (unchanged)")
    try:
        target = authorize(raw, os.environ.get("SMARTOCR_TEST_ALLOW_DESTRUCTIVE"))
        probe = create_db_engine(raw, pool_size=1, max_overflow=0)
        try:
            verify_identity(probe, target)
        finally:
            probe.dispose()
    except UnsafeTestDatabaseError as exc:
        pytest.fail(str(exc), pytrace=False)
    return raw
```

- `migrated_engine`: add `validated = False`; set `validated = True` after `upgrade`; `finally:` → `if validated: command.downgrade(...)`. Same pattern for `probe_table`'s `DROP`.
- `verify_identity` is called with `allow_remote=bool(os.environ.get("SMARTOCR_TEST_ALLOW_REMOTE_SERVER"))` so the loopback rule is enforced, not assumed.
- `alembic_config`: after `set_main_option(...)`, assert `config.get_main_option("sqlalchemy.url")` is non-empty (§5.6 target binding); every engine is built from the fixture value; nothing re-reads the environment after validation.
- Do not touch `alembic/env.py`, revisions, models or app code.

### 6.3 Message contract (exact texts the tests assert)

```
SMARTOCR_TEST_DATABASE_URL is set but destructive authorization is missing.
Refusal reason: authorization_missing
Target: postgresql+psycopg2://***@localhost:5434/smartocr_b03_test
A test run executes 'alembic downgrade base' before and after every database
test, which drops every table in the target database.
Set SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes ONLY for a disposable database that
you created for this run and will delete afterwards. No operation was performed.
```

Reason codes, one per refusal: `authorization_missing`, `unparsable_url`, `non_postgresql_url`, `database_name_not_disposable`, `database_name_protected`, `provisioning_marker_missing`, `provisioning_marker_invalid`, `database_redirect_detected`, `standby_database`, `non_loopback_server`, `test_role_not_dedicated`, `unknown_schemas_present`, `unknown_tables_present`, `unexpected_objects_present`, `unexpected_extensions_present`. Every message ends with `No operation was performed.` and carries the masked target.

### 6.4 Things the implementation must **not** do

- Do not read or echo a password; do not write the URL to a file or log.
- Do not commit `SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes` anywhere, including `.env.example` (that file is team-owned; propose the addition to Kimheang separately if desired).
- Do not change the "URL unset → skip" behaviour.
- Do not widen the pattern to "contains test" to make a real database pass.
- Do not create, set or "repair" the provisioning marker from the suite; a missing marker means the target is not disposable, and that is the end of the run.
- Do not loosen the marker, loopback, schema or extension checks to make an environment pass; a failing check is the guard working as specified.

## 7. Required regression tests (`T-B04-26`, split)

All unit cases use `monkeypatch.setenv`/`delenv` and the injected catalog — no database needed; the integration case reuses the existing skip mechanism.

| ID | Case | Type | Expected |
|---|---|---|---|
| T-B04-26a | URL set, flag absent | unit | `UnsafeTestDatabaseError('authorization_missing')`; `pytest.fail` when wired |
| T-B04-26b | URL set, flag `yes`, name `smartocr` | unit | `database_name_protected` (denylist wins even though pattern would reject) |
| T-B04-26c | flag `yes`, name `mydatabase` | unit | `database_name_not_disposable` |
| T-B04-26d | `sqlite:///x` and `postgresql+asyncpg://…` with flag `yes` | unit | `non_postgresql_url` |
| T-B04-26e | URL with password `s3cret` | unit | message contains masked URL; `s3cret` **not** in message |
| T-B04-26f | injected catalog returns `{"accounts", "orders"}` | unit | `unknown_tables_present` |
| T-B04-26g | injected identity says `current_database() != target.database` | unit | `database_redirect_detected` |
| T-B04-26h | injected `pg_is_in_recovery()` true | unit | `standby_database` |
| T-B04-26i | URL unset | unit | skip preserved (fixture skips before any guard call) |
| T-B04-26j | conforming disposable DB **with the provisioning marker set**, both variables set | integration | suite runs; setup downgrades then upgrades; teardown downgrades; two separate-invocation refusals are recorded in the evidence: flag unset → `authorization_missing`, marker absent → `provisioning_marker_missing`; in both the database is untouched |
| T-B04-26k | injected settings: `smartocr.test_disposable` unset | unit | `provisioning_marker_missing` |
| T-B04-26l | injected settings: marker value `no` | unit | `provisioning_marker_invalid` |
| T-B04-26m | injected catalog: extra schema `sales` | unit | `unknown_schemas_present` |
| T-B04-26n | injected catalog: a view in `public` | unit | `unexpected_objects_present` |
| T-B04-26o | injected catalog: extension `vector` | unit | `unexpected_extensions_present` |
| T-B04-26p | injected server address `10.0.0.5`, no remote flag | unit | `non_loopback_server` |
| T-B04-26q | remote flag set, role `postgres` | unit | `test_role_not_dedicated` |
| T-B04-26r | `alembic_config` target binding | unit | `sqlalchemy.url` is always non-empty after the fixture sets it, so the `env.py` fallback is unreachable |

`T-B04-26j`'s refusal demonstration is a **separate pytest invocation** recorded in the evidence file, not a permanent test that mutates session-scoped state.

## 8. Verification and evidence requirements

Executed by the student, recorded by the student, reviewed by the agent:

1. Create a disposable cluster exactly as the 2026-12-07 evidence describes (loopback, `initdb -A trust`, temporary data directory, non-default port).
2. Create `smartocr_r01_test` **and provision the marker** (operator commands, never suite commands):

   ```sql
   CREATE DATABASE smartocr_r01_test;
   ALTER DATABASE smartocr_r01_test SET smartocr.test_disposable = 'yes';
   ALTER DATABASE smartocr_r01_test SET smartocr.test_provisioned_at = '<ISO-8601 timestamp>';
   ```

   If a password is used instead of loopback trust, create a dedicated role that exists only on this cluster (`smartocr_test_r01`); never reuse a real environment's credentials (§5.5).
3. **Refusal run A:** set `SMARTOCR_TEST_DATABASE_URL` only → `python -m pytest tests/test_migrations.py -q` → expect failures with `authorization_missing`; capture the output; confirm no tables were dropped (the database is untouched).
4. **Refusal run B:** remove the marker from a second disposable database (`smartocr_r01_nomarker_test`, no `ALTER DATABASE ... SET`) → expect `provisioning_marker_missing`; capture the output; confirm nothing was touched.
5. **Happy run:** set both variables against the marked database → `python -m pytest -q` → all previous tests plus the new guard tests pass; capture counts and exit status.
6. Stop and delete the cluster; record cleanup commands.
7. New evidence file `docs/09-implementation/evidence-index/<date>-B04-R01-pytest.md`: environment, exact commands (including the marker provisioning), actual outputs, both refusal proofs, limitations (single PG version, no CI). No passwords, no raw URLs.
8. `DEF-B04-01` stays **Open** in `B04-verification-review-2026-12-08.md` until that evidence exists.

## 9. Documentation updates required by this remediation

| Record | Update |
|---|---|
| `backend/B04-verification-review-2026-12-08.md` | `DEF-B04-01` row: point at this spec; status remains Open until §8 evidence exists |
| `backend/FOUNDATION_REVIEW-2026-12-08.md` | remediation item 1 marked "specified" (not done) |
| `PROGRESS.md` | B04 row + a remediation-slice table (R01 specified; R02–R05 queued) |
| `traceability/BLOCKERS_AND_DECISIONS.md` | `B-09` note (spec provided; supervisor confirmation still absent) + Part 3 log |
| `backend/tests/README.md` | (student, after implementation) how to run DB tests: two variables, disposable-only |

## 10. Acceptance criteria for closing `DEF-B04-01`

| ID | Criterion |
|---|---|
| AC-R01-01 | No `downgrade`/`upgrade`/`DROP` executes unless L0+L1+L2+L3 all passed in the same session |
| AC-R01-02 | URL set without the flag → run fails with `authorization_missing`; nothing modified |
| AC-R01-03 | Non-conforming or protected name → failure even with the flag |
| AC-R01-04 | Unknown table, view, schema, extension, redirect, standby or unmarked database → failure; no partial operations |
| AC-R01-05 | No message, log or evidence contains a password or raw URL |
| AC-R01-06 | URL unset → skip preserved, message unchanged |
| AC-R01-07 | Guard unit tests pass without a database; full suite passes on a marked disposable cluster |
| AC-R01-08 | No change to `0001`–`0003`, models, `app/` code, `alembic/env.py` semantics, or public contracts |
| AC-R01-09 | Evidence file, records and registers updated; commit hash recorded |
| AC-R01-10 | The provisioning marker is required, is never created or set by the suite, and is demonstrated present in the happy run and absent in refusal run B |
| AC-R01-11 | A non-loopback server is refused unless the remote opt-in **and** a dedicated `smartocr_test*` role are both present |
| AC-R01-12 | Credentials exist only on the disposable instance; the evidence records the credential policy actually used |
| AC-R01-13 | Destructive operations run only against the fixture-validated target: `sqlalchemy.url` is asserted non-empty and nothing re-reads the environment after validation |

## 11. Out of scope for this slice

`B04-R02` (constraint names), `B04-R03` (CHECK drift), `B04-R04` (unit/DB classification), `B04-R05` (fresh verification) — queued behind R01; CI workflow and service-container wiring (Kimheang, `B-08`); `.env.example` changes (team-owned); any schema change; `DEF-B02-01`'s application-side guard (`B-06`).

## 12. Agent review checklist (applied to the student's diff)

1. Gate lives in `database_url`; no other fixture can bypass it.
2. Validation order: L1 → L2 → connect → L0 + L3; nothing destructive before the marker and identity checks pass.
3. `validated` flag actually guards both `finally` teardowns.
4. `make_url` used; masked rendering; grep the diff for the literal URL or password.
5. Pattern, denylist, table set, marker keys, schema and extension allowlists exactly as specified; no loosening "to make it pass".
6. Tests assert the reason codes and the `No operation was performed.` line; the password-absence test exists.
7. Skip path unchanged; no new dependency; no app-code import from `tests/`.
8. Records updated per §9 before the run is claimed.
9. The suite contains no command that creates, sets or repairs the provisioning marker; the marker appears only in the documented provisioning procedure and the evidence file.
10. Loopback, remote opt-in and dedicated-role rules implemented as specified; the `alembic_config` binding assertion exists.
11. The evidence shows refusal run B (missing marker) with the database untouched, not just the flag refusal.

---

## 13. Student implementation walkthrough (concise)

**Who does what.** You (the student) do all six steps; the agent only reviews the result against §12. (1) **Provision** — the disposable cluster, the test database, the provisioning marker and (only if a password is used) a dedicated role, per §5.5 and §8; the suite never provisions anything. (2) **Implement** `tests/db_guard.py` — `DisposableTarget`, `UnsafeTestDatabaseError`, `authorize()` for L1+L2, `verify_identity()` for L0+L3 with injectable settings and catalog readers so the refusal paths are testable without a database. (3) **Wire** `conftest.py` — the guard call inside `database_url`, `validated` flags in `migrated_engine`/`probe_table`, the binding assertion in `alembic_config`. (4) **Write** the tests `T-B04-26a…r`. (5) **Verify** — refusal run A, refusal run B, happy run; record the evidence file. (6) **Update the records** per §9 and present the diff.

**Validation order, exactly as it executes at session start:** read the environment → skip if no URL (unchanged) → check the opt-in flag → parse the URL, apply the name pattern and denylist → open **one read-only connection** → read the provisioning marker → check `current_database()`, recovery state and listener address → check schemas, tables, objects and extensions → dispose the connection → return the **validated string** → set `validated = True` → only now may `downgrade`/`upgrade` run → teardown downgrades only if `validated` is True.

**Failure handling.** Any failed check raises `UnsafeTestDatabaseError(reason)`; the fixture converts it to `pytest.fail(message, pytrace=False)`. The message carries the reason code and the masked target and ends with "No operation was performed." Nothing is created, dropped or truncated — the identity connection issued `SELECT`s only, and it is always disposed. One refusal fails the whole session; do not "warn and continue". The only skip in the system is the unchanged no-URL case.

**Regression-test expectations.** `T-B04-26a…i` and `k…r` must pass **without any database** (monkeypatched environment, injected settings/catalog); each asserts one reason code and, for the password case, that the secret is absent from the message. `T-B04-26j` runs on the marked disposable database and additionally captures the two separate-invocation refusal demonstrations. No test may create the marker, widen a pattern, or bypass the fixture.

**What "done" means.** `AC-R01-01…13` are all evidenced, the §12 checklist passes in review, the evidence file exists with both refusal proofs, and the records are updated. Only then does `DEF-B04-01` close; `B04-R02` does not start before that. If a check seems too strict for your environment, ask — loosening a check silently is the one thing this specification forbids.
