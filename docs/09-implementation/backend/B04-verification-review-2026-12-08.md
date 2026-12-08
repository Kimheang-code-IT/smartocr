# B04 — Verification review: migration and constraint test matrix

## 1. Identification

| Field | Value |
|---|---|
| Record ID | B04 (verification review) |
| Title | Review of the executed migration/constraint suite and its coverage |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-08 (review); suite written 2026-12-07 |
| Issue / requirement | #50 database, #49 foundation — issue text **UNVERIFIED** (`B-01`) |
| Phase / week | P4 Week 9 |
| Status (design) | **Proposed** — the B04 matrix in `B03 §7` is still a proposal |
| Status (implementation) | **Implemented** — 18 schema/migration tests (`4f5ac7a`), the B04-R01 guard + 33 unit tests + guard-wired `conftest.py`, the R02–R05 hardening (`test_constraint_catalog.py`, `db` marker classification); all guard/test slices **AI-assisted under `DEC-12`** |
| Status (verification) | **Passed for the stated tests** — 64 passed on 2026-12-08 against a marked disposable PostgreSQL 16.13 (`evidence-index/2026-12-08-B04-R01-pytest.md`: refusal runs A/B + happy run; `evidence-index/2026-12-08-B04-R05-pytest.md`: populated-schema guard validation, catalog tests, marker selections, no-DB runs) |
| Branch / commit / PR | `feature/49-backend-foundation`; `4f5ac7a` (tests), `df6a29d` (schema under test); local only |
| Reviewer | **Pending:** Kimheang (queue/schema semantics); student self-review required |

**Scope.** What the committed suite in `backend/tests/test_migrations.py` (4 tests) and `backend/tests/test_core_schema.py` (14 tests) actually proves, what it does not, and which findings follow.
**Non-scope.** Changing tests, the schema or the fixtures; re-running the suite; approving the schema.

**Why this record exists.** B04 owned 18 committed tests but had no implementation record of its own — its matrix lives in `B03 §7` and its result in `evidence-index/2026-12-07-B03-B04-pytest.md`. This record is the missing coverage review, not a second copy of either.

---

## 2. Test inventory — what each test actually proves

### 2.1 `tests/test_migrations.py` (4)

| Test | Proves | Depends on |
|---|---|---|
| `test_upgrade_from_empty_creates_core_tables` | `alembic upgrade head` on an empty database creates exactly the 11 tables plus `alembic_version` | disposable DB |
| `test_single_head_and_current_revision` | one head; DB revision equals script head | disposable DB |
| `test_no_autogenerate_drift` | `alembic check` reports no diff between `Base.metadata` and the DB | disposable DB |
| `test_downgrade_base_then_upgrade` | `downgrade base` leaves only `alembic_version`; `upgrade head` rebuilds | disposable DB |

### 2.2 `tests/test_core_schema.py` (14, including one 4-case parametrisation)

| Test | Constraint under test | Table |
|---|---|---|
| `test_root_document_name_is_unique_case_insensitively` | `uq_documents_root_name` | documents |
| `test_same_name_allowed_in_different_folders` | `uq_documents_child_name` scoping | documents |
| `test_email_uniqueness_is_case_insensitive` | `uq_users_email_lower` | users |
| `test_document_cannot_reference_another_accounts_folder` | composite FK `(folder_id, account_id)` | documents |
| `test_job_cannot_reference_another_accounts_document` | composite FK `(document_id, account_id)` | ocr_jobs |
| `test_duplicate_job_intent_is_rejected` | `uq_ocr_jobs_account_id_idempotency_key` | ocr_jobs |
| `test_document_checks_reject_invalid_values` (4 cases) | `size_positive`, `review_state`, `source`, `storage_key_prefix` | documents |
| `test_job_checks_reject_invalid_status_and_partial_lease` | `status`, partial `lease_all_or_none` | ocr_jobs |
| `test_page_number_must_be_positive` | `number_positive` | document_pages |
| `test_duplicate_page_result_is_rejected` | `uq_page_results_job_id_page_number_attempt_number` | page_results |
| `test_corrections_are_not_in_this_revision` | scope guard: `corrections`/`extracted_fields` absent | — |

### 2.3 Coverage by table

| Table | Any test? | Comment |
|---|---|---|
| `accounts` | **No** | `name_not_blank` untested |
| `users` | Yes (email) | `oidc_subject` uniqueness, `email_shape`, `disabled` untested |
| `roles` | **No** | both uniqueness rules untested (`F-B03-03`) |
| `role_permissions` | **No** | `action` CHECK, PK, CASCADE untested |
| `memberships` | **No** | `status` CHECK, composite PK, RESTRICT untested |
| `folders` | **No** | self-parent, both name indexes, cross-account parent untested (`F-B03-07`) |
| `documents` | Yes | name scoping, four checks; `version`, blank name, `mime_type` untested |
| `document_pages` | Yes | page number only; CASCADE untested |
| `ocr_jobs` | Yes | status, partial lease, idempotency; `attempt_range`, claim indexes untested |
| `ocr_job_attempts` | **No** | attempt uniqueness, positivity, CASCADE untested |
| `page_results` | Yes | duplicate key only; confidence/duration/attempt positivity untested |

---

## 3. Findings

### DEF-B04-01 — the test fixture is destructive with no guard

| Field | Value |
|---|---|
| Classification | **Confirmed code reading** |
| Impact | `tests/conftest.py:88-95` runs `command.downgrade(alembic_config, "base")` before *and* after every database test. Whatever database `SMARTOCR_TEST_DATABASE_URL` points at loses its schema. A mistyped variable, a copied `.env`, or a teammate pointing it at staging destroys data. Nothing checks that the target is disposable. |
| Priority | P2 (safety; policy `C6` forbids destructive operations outside local/test) |
| Affected files | `backend/tests/conftest.py:88-95`; `backend/tests/test_migrations.py:52-56` |
| Proposed resolution (not implemented) | **Implemented and verified 2026-12-08 (AI-assisted under `DEC-12`; `B-09` open, student line-by-line review outstanding).** Four-layer guard per `backend/B04-R01-fixture-safety-spec-2026-12-08.md`: operator-provisioned database marker (`smartocr.test_disposable=yes`, never suite-set; `provisioned_at` recorded), explicit `SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes` opt-in, disposable-name pattern plus protected deny-list, server-side identity/topology/catalog checks (redirect, recovery, loopback listener, schemas, unexpected objects, extensions), fail-closed `pytest.fail`, masked targets (including sensitive query parameters), guarded setup/teardown teardowns, `alembic_config` target binding, restricted-credential and dedicated-role rules. Files: `tests/db_guard.py`, `tests/test_db_guard.py` (33 unit tests), guard-wired `tests/conftest.py`. **`§8` evidence exists** (`evidence-index/2026-12-08-B04-R01-pytest.md`): refusal run A `authorization_missing`, refusal run B `provisioning_marker_missing` (both with the target verified untouched), happy run 58 passed on a marked disposable PostgreSQL 16.13, cluster deleted. Limitations: single PG/Python version, remote branch unit-tested only, no CI (`B-08`) |
| Required review | Student (safety) + Kimheang (CI integration, `B-08`) |
| Planned regression test | `T-B04-26` — **written and run as `T-B04-26a…r`** (`tests/test_db_guard.py`, 33 tests; a–e authorize/refusal, k–r marker/identity/catalog/role, i skip path, r binding). All pass without a database; integration behaviour demonstrated in the 2026-12-08 evidence file |
| Roadmap task | B04; H01; feeds CI (`B-08`) |

### DEF-B04-02 — `alembic check` cannot detect `CHECK`-constraint drift

| Field | Value |
|---|---|
| Classification | **Confirmed tool limitation** (Alembic's autogenerate has no built-in `CHECK` comparison); the practical consequence is reasoned, not demonstrated by an experiment here |
| Impact | `test_no_autogenerate_drift` passes even if a `CHECK` in the models differs from the one in the migration. All the `CHECK` constraints are therefore "hand-synchronised by review only" — **23 of them, not 15** (count corrected by metadata/migration inspection 2026-12-08). A green drift test creates false confidence. |
| Priority | P2 (verification quality) |
| Affected files | `backend/tests/test_migrations.py:41-47`; every `CheckConstraint` in `0001`–`0003` and the model modules |
| Proposed resolution (not implemented) | **Implemented and verified 2026-12-08** (B04-R03, spec `B04-R02-R05-test-hardening-spec-2026-12-08.md` §3, AI-assisted under the owner's V2.0 continuation; `B-09` open): `T-B04-27` in `tests/test_constraint_catalog.py` — inventory equality (metadata `(table, name)` set == `pg_constraint` set) plus normalized definition equality (documented conservative normalization; literal-verbatim, cast-stripping, `=ANY(ARRAY[...])`→`IN` folding, `~~`→`LIKE`, paren removal). **Recorded limitation:** grouping-only rewrites are indistinguishable; manual review still required for token-order-preserving rewrites. Evidence: `evidence-index/2026-12-08-B04-R05-pytest.md` §2 |
| Required review | Student (normalization rules); Kimheang on whether CI should enforce it |
| Planned regression test | `T-B04-27` — **written and run**; 4 catalog tests pass on PostgreSQL 16.13 |
| Roadmap task | B04; H01 |

### DEF-B04-03 — only full downgrade is exercised

| Field | Value |
|---|---|
| Classification | **Confirmed code reading** |
| Impact | The suite always goes `head → base → head`. It never downgrades one step (`0003 → 0002`) and never upgrades a database that already contains data. A broken intermediate `downgrade()` (for example a wrong drop order or a forgotten index) would not be caught; `test_downgrade_base_then_upgrade` passes because it drops everything at once. |
| Priority | P3 |
| Affected files | `backend/tests/test_migrations.py:52-56`; `backend/tests/conftest.py:88-95` |
| Resolution | **Implemented 2026-12-08** (scope added by the owner, `DEC-13`; AI-assisted, `B-09` open): `backend/tests/test_migration_steps.py` — linear-chain precondition, per-revision catalog fingerprint re-asserted on every arrival of a one-step walk down and back up, and a non-empty `0002 → head → 0002` round trip. Tests only; no revision, model or `env.py` changed. Commit `18acbec`. |
| Required review | Student |
| Regression test | `T-B04-28` — **executed 2026-12-08**: 3 passed; full suite 67 passed; sensitivity probe detected 5/5 injected drifts (`evidence-index/2026-12-08-B04-T28-pytest.md`). Status: Implemented; Passed for stated tests. Limitations: synthetic single-tenant rows, `public` schema only, no data-transforming revision exists yet, single PG 16.13 environment |
| Roadmap task | B04; G01 |

### DEF-B04-04 — no test asserts a constraint name (ties to `AC-08`)

| Field | Value |
|---|---|
| Classification | **Confirmed code reading** |
| Impact | The naming convention (`base.py:14-20`) is the reason migrations are stable, but no test reads a constraint name. The 2026-12-07 defect "names doubled" was found by a human reading `pg_constraint`, not by a test. `AC-08` is corrected to "design-defined, not verified" in `B02 §2` under `DEC-11`; this finding is the missing test behind that correction. |
| Priority | P3 |
| Affected files | `backend/tests/test_core_schema.py`; `backend/app/db/base.py:14-20` |
| Proposed resolution (not implemented) | **Implemented and verified 2026-12-08** (B04-R02, spec §2, AI-assisted under the owner's V2.0 continuation; `B-09` open): `T-B04-29` in `tests/test_constraint_catalog.py` asserts the stable set (`pk_documents`, `fk_documents_folder_id_account_id_folders`, `ck_documents_review_state`, plus indexes `ix_folders_account_id_parent_id`, `uq_documents_root_name`, `uq_users_email_lower`) and full naming-convention conformance from the catalog (every PK `pk_<table>`, FK `fk_<table>_<cols>_<reftable>`, UQ `uq_<table>_<cols>`; standalone indexes prefixed `ix_`/`uq_`, non-partial non-expression indexes exactly `ix_<table>_<cols>`; `alembic_version` excluded as suite infrastructure). Evidence: `evidence-index/2026-12-08-B04-R05-pytest.md` §2 |
| Required review | Student |
| Planned regression test | `T-B04-29` — **written and run**; closes this finding and the test half of the corrected `AC-08` (`DEC-11`/`DEF-B02-08`) |
| Roadmap task | B04; closes the test half of `DEF-B02-08` |

### DEF-B04-05 — the untested `CHECK`/uniqueness surface is the larger half

| Field | Value |
|---|---|
| Classification | **Confirmed code reading** (test inventory vs DDL inventory) |
| Impact | Untested: `accounts.name_not_blank`; `roles.key_not_blank` plus both uniqueness rules; `role_permissions.action`/`resource_type_not_blank`; `memberships.status`; folder self-parent and both name indexes; `documents.version_positive`, blank name, and the absence of any `mime_type` rule; `ocr_jobs.attempt_range`; `ocr_job_attempts.number_positive` and its unique key; `page_results.confidence_range`, `duration_non_negative`, `attempt_positive`; trashed-name reuse for documents and folders; every `CASCADE`/`RESTRICT` path. `documents.mime_type` and `folders.name` also have **no** content rule beyond non-blank, which is an upload-policy decision (`Q-B04-01`), not a test gap. |
| Priority | P3 |
| Affected files | `backend/tests/test_core_schema.py`; all three revisions |
| Proposed resolution (not implemented) | Add a table-driven negative matrix rather than one function per constraint, so coverage is visible in one place. |
| Required review | Student |
| Planned regression test | `T-B04-30` — table-driven constraint matrix. **Not written, not run.** |
| Roadmap task | B04; H01 |

### DEF-B04-06 — database tests are indistinguishable from unit tests, and skips look green

| Field | Value |
|---|---|
| Classification | **Confirmed code reading** |
| Impact | There is no pytest marker separating DB tests from pure unit tests, so a CI job cannot select "the fast tests" or "the PostgreSQL tests" without path filtering. The no-database run reports `2 passed, 23 skipped` with exit 0; a reader skimming CI output can mistake that for a passing suite. |
| Priority | P3 |
| Affected files | `backend/pyproject.toml:26-30`; `backend/tests/conftest.py:28-36` |
| Proposed resolution (not implemented) | **Test half implemented 2026-12-08** (B04-R04, spec §4, AI-assisted; `B-09` open): `db` marker registered in `backend/pyproject.toml` (provisional B01-proposal change, `B-06` open — Kimheang review required); `pytestmark = pytest.mark.db` on `test_db_session.py`, `test_migrations.py`, `test_core_schema.py`, `test_constraint_catalog.py`; `T-B04-31` verifies registration and classification without a database. Selection evidenced: `-m db` → 29 selected, `-m "not db"` → 35 in ~1s (`evidence-index/2026-12-08-B04-R05-pytest.md` §3). **CI half remains open** (Kimheang, `B-08`): the DB job must run `pytest -m db` explicitly and fail on zero collected DB tests |
| Required review | Kimheang (CI) + student |
| Planned regression test | `T-B04-31` — **written and run** (registration + classification) |
| Roadmap task | B01/B04; `B-08` |

### DEF-B04-07 — the executed evidence is not reproducible by a teammate

| Field | Value |
|---|---|
| Classification | **Integration dependency** |
| Impact | The 25-pass result came from a disposable cluster created for one session and deleted. No CI job exists, no service container, no clean-venv install was verified. The result is genuine but unauditable without recreating the environment; the thesis must present it as "executed once, locally, on 2026-12-07". |
| Priority | P2 (evidence quality, not code correctness) |
| Affected files | `docs/09-implementation/evidence-index/2026-12-07-B03-B04-pytest.md`; `.github/` (no workflow) |
| Proposed resolution (not implemented) | A GitHub Actions job with a PostgreSQL service container running `pytest` (Kimheang owns CI, `#57`, **UNVERIFIED**). Until then, record the exact commands and versions, which the evidence file already does. |
| Required review | Kimheang (DevOps) |
| Planned regression test | Not a test; a CI pipeline. Blocked on `B-08`. |
| Roadmap task | H01/H02; `B-08` |

---

## 4. Verification gaps (summary)

| Gap | Consequence | Owner |
|---|---|---|
| No tenant-isolation test above the FK layer | Repository scoping is unverified because no repository exists (`B05` plan only) | student + Kimheang |
| No concurrency/claim test (`FOR UPDATE SKIP LOCKED`, stale lease) | Queue design (`D3`) unproven; `DEF-B03-01` untested | student + Kimheang |
| ~~No migration on non-empty data, no intermediate downgrade~~ — **addressed 2026-12-08** by `T-B04-28` for the current revisions (`evidence-index/2026-12-08-B04-T28-pytest.md`) | Residual: data-transforming revisions untested (none exist) | student |
| No CHECK-drift detection | Model/DDL divergence possible while all tests pass | student |
| No CI, no clean environment | Evidence not reproducible | Kimheang |
| Only PostgreSQL 16.13; Python 3.13.5 | Version support unproven | student |
| `mime_type` has no rule at all | Upload policy undecided (`Q-B04-01`) | Kimheang (`C2`) |

**New open question from this module:** `Q-B04-01` — is there an approved MIME/type allow-list, and should it be a DB `CHECK`, an application rule, or both? It is an upload-security decision owned by Kimheang and must not be invented here.

---

## 5. Required reviews and next tests

| Action | Owner | Gate |
|---|---|---|
| Guard the destructive fixture (`DEF-B04-01`) | student | **done 2026-12-08** — guard implemented + verified (`evidence-index/2026-12-08-B04-R01-pytest.md`); Kimheang CI wiring still pending (`B-08`) |
| Decide what "verified" means for `CHECK` constraints (`DEF-B04-02`) | student + Kimheang | **test half done 2026-12-08** — `T-B04-27` compares inventory + normalized definitions with a recorded limitation; Kimheang's CI decision pending |
| Add the table-driven negative matrix (`DEF-B04-05`) | student | after the schema review |
| Add the DB marker and a CI job (`DEF-B04-06`, `DEF-B04-07`) | Kimheang | marker + selection evidence done 2026-12-08; CI job itself pending (`B-08`) |
| Re-run the suite and record a fresh evidence file | student | **done 2026-12-08** — `evidence-index/2026-12-08-B04-R05-pytest.md` (64 passed) |

---

## 6. Learning notes and defense questions (for later study — **not yet answered**)

1. Why does `downgrade base` pass while a one-step downgrade might not? Which object orderings differ?
2. Why can a test suite be green and still hide a `CHECK`-constraint mismatch?
3. If you point `SMARTOCR_TEST_DATABASE_URL` at a database with real documents and run the suite, what exactly happens, in order?
4. Which single test would you add first to make `AC-08` honest?
5. Explain why "25 passed" in a deleted cluster is weaker evidence than "25 passed" in CI — and why it is still real evidence.
6. What does `2 passed, 23 skipped` tell a reader who does not know the fixture?
