# Backend Foundation Review — consolidated (2026-12-08)

**Owner:** Un Vongvechika (@Ladychka)
**Scope:** the committed backend foundation at `8d8a41f` (B02), `df6a29d` (B03) and `4f5ac7a` (B04) on `feature/49-backend-foundation`.
**Nature:** a technical review record. It is **not** an approval, a verification run or evidence that the student understands the code.

| Axis | State at the end of this review |
|---|---|
| Design | **Proposed.** B01 conventions, B02 sync session strategy, the 11-table core schema and the B04 matrix are all proposals; `B-04`, `B-05`, `B-06`, `R-08` remain open |
| Implementation | **Implemented / in progress.** B02 implemented for its stated files; B03/B04 an unapproved provisional draft |
| Verification | **Passed for the 2026-12-07 stated tests only** (25 passed on a disposable PostgreSQL 16.13, cluster deleted). **No test was executed on 2026-12-08** |
| Review | Findings recorded per module (`B02 §10`, `B03 §11`, `B04-verification-review-2026-12-08.md`); teammate review pending |
| Academic readiness | **Not demonstrated.** The student has not yet answered the defense questions or explained the code line by line |

**What was read:** `app/core/config.py`, `app/db/{base,session,mixins,models}.py`, `app/modules/{users,documents,ocr}/models.py`, `alembic/{ini,env.py,versions/0001..0003}`, `tests/{conftest,test_db_session,test_migrations,test_core_schema}.py`, and the B02/B03 records plus both evidence files — all from Git.
**What was not done:** no code, test, migration or fixture changed; no test run; no database contacted; nothing pushed; `smartocr/AGENTS.md` untouched.

---

## 1. Confirmed findings

Findings that follow directly from the committed lines or from documented tool behaviour. Counted: **31**.

| Module | IDs | Confirmed content |
|---|---|---|
| B02 (session lifecycle) | `DEF-B02-01,03,04,05,07,08` | URL validation duplicated and loose; `autoflush=False` is an undocumented contract; `expire_on_commit=False` with no version check; readiness probe has no caller; `.env` depends on process CWD and settings are cached; `AC-02`/`AC-07`/`AC-08` were weakly or not verified (`AC-08` now corrected under `DEC-11`) |
| B03 (schema) | `F-B03-01,02,04,05,06,08,09,10,11` | Cross-account role assignment impossible to constrain with the current shape; role-key case rules disagree; owner FKs are global; folder cycles beyond self-parent; missing folder/date index; page result can mix job and document; raw text mutable; retry bounds unchecked; phantom attempt numbers |
| B03 (new) | `DEF-B03-01,02,03,04,05,07,08,09,10,11` | `processing` legal without a lease; `updated_at` not maintained for Core/raw updates; `is_system` and `account_id` can disagree; name uniqueness ignores whitespace; no sha256 format check; page result need not match a real page row; eight FK columns unindexed; blank `idempotency_key`; status vocabularies duplicated in Python and SQL; `page_count` unconstrained |
| B04 (verification) | `DEF-B04-01,02,03,04,05,06` | Destructive fixture with no guard; `alembic check` cannot compare `CHECK` constraints; only full downgrade exercised; no constraint-name assertions; large untested constraint surface; no DB/unit marker and skips report green |

The single most consequential pair is **`DEF-B04-01`** (a misplaced `SMARTOCR_TEST_DATABASE_URL` wipes a schema) and **`DEF-B03-01`** (a `processing` job can be permanently invisible to lease recovery).

## 2. Potential defects

Plausible consequences that the code suggests but that were **not** executed or observed. Counted: **3**.

| ID | Why it is only potential | What would confirm it |
|---|---|---|
| `DEF-B02-02` | The absence of defensive handling around `rollback()`/`close()` is confirmed; whether a failure actually masks the original exception depends on driver/session state | A fake session whose `rollback()` raises (`T-B02-09`) |
| `DEF-B02-06` | `pool_timeout` is not a connect timeout (confirmed by reading); the practical hang duration is untested | A test against an unroutable address (`T-B02-12`) — may stay unverified locally |
| `DEF-B03-06` | "One in-flight job per document" is a plausible rule, not an agreed one; the schema permits N jobs | A product decision (`Q-B03-01`) before any test |

`DEF-B04-02`'s *consequence* is also reasoned rather than demonstrated, but the underlying limitation (no `CHECK` comparison in Alembic autogenerate) is documented behaviour, so it is counted as confirmed.

## 3. Verification gaps

**Finding-level (4):** `F-B03-03`, `F-B03-07`, `F-B03-12` (identity, `0002` and `0003` test coverage) and `DEF-B04-07` (evidence not reproducible by a teammate).

**Environment and method (7):**

| Gap | Consequence |
|---|---|
| No test above the FK layer for tenant isolation | Repository scoping unverified — no repository exists (`B05` plan only) |
| No concurrency, claim or stale-lease test | The queue design (`D3`) is unproven; `DEF-B03-01` untested |
| ~~No non-empty migration or intermediate downgrade~~ — addressed 2026-12-08 (`T-B04-28`, `evidence-index/2026-12-08-B04-T28-pytest.md`) | Residual: no data-transforming revision exists to test; `G01` still needs a real deployment path |
| No `CHECK`-constraint drift detection | Models and DDL can diverge while every test passes |
| No CI, no clean-venv run | Evidence is genuine but not reproducible |
| Only PostgreSQL 16.13 / Python 3.13.5 | Version support unproven |
| `documents.mime_type` has no rule at all | Upload-content policy undecided (`Q-B04-01`) |

**Explicit non-claims:** nothing here verifies OCR accuracy, latency, search quality, storage behaviour or any D1–D9 decision. The 25-pass result is an observation from 2026-12-07, not a property of the branch today.

## 4. Required design decisions

| Decision | What it settles | Findings it unblocks | Owner |
|---|---|---|---|
| `R-08` identity ownership | Who authors `accounts/users/roles/memberships`; whether `0001` is rewritten | `F-B03-01..03`, `DEF-B03-03` | Kimheang + Vongvechika |
| `B-05` / A02 Q1–Q20 | Service contracts, role vocabulary, pagination, idempotency header, error registry | `DEF-B02-04`, `DEF-B03-09`, `Q-B03-05` | Kimheang |
| `D3` queue mechanism | Whether a PostgreSQL queue is used, and the claim/lease semantics | `DEF-B03-01`, `DEF-B03-06`, `F-B03-10`, concurrency tests | Team + Kimheang |
| `D4` OIDC provider | Whether `users` is global, whether an `issuer` column is needed | `Q-B03-02` | Kimheang |
| `D5` OCR output contract | Result shape, confidence semantics, page-row ordering | `DEF-B03-07`, `F-B03-08`, `F-B03-11` | Kimheang |
| `D1` / Q14 role and permission vocabulary | `resource_type` enumeration, action list | `Q-B03-05` | Team + Kimheang |
| `R-07` version/ETag | Whether `documents.version` is authoritative and how it is bumped | `DEF-B02-04`, `DEF-B03-02` | Kimheang + Vongvechika |
| Retry policy (`D04`) | `max_attempts` default and ceiling | `F-B03-10`, `DEF-B03-01` | Kimheang + Vongvechika |
| Retention / deletion (`G04`, `D9`) | Whether OCR history survives document deletion; whether tenant deletion is a saga | `Q-B03-03`, `Q-B03-06` | Team + supervisor |
| `Q-B03-01` | One in-flight job per document | `DEF-B03-06` | Kimheang |
| `Q-B03-04` | One role per membership or many | schema of `memberships` | Kimheang |
| `Q-B04-01` | Approved MIME/type allow-list and where it is enforced | upload security (`C2`) | Kimheang |
| `DEF-B03-04` (product rule) | Whether whitespace-equivalent names are duplicates | name indexes | Kimheang + Vongvechika |

## 5. Prioritized remediation tasks

Ordered by risk, not by effort. Nothing here may be started before its gate.

| # | Task | Findings | Owner | Gate |
|---|---|---|---|---|
| 1 | Guard the destructive test fixture (explicit disposable-DB opt-in) | `DEF-B04-01` | Vongvechika | **implemented + verified 2026-12-08** (`B04-R01-fixture-safety-spec-2026-12-08.md`, `DEC-12`; `evidence-index/2026-12-08-B04-R01-pytest.md`); Kimheang CI wiring still pending (`B-08`) |
| 2 | Make `processing` require a lease; add status/timestamp coherence | `DEF-B03-01` | Vongvechika | `D3`/`D04` review |
| 3 | Decide and, if adopted, enforce one in-flight job per document | `DEF-B03-06` | Kimheang | `Q-B03-01` |
| 4 | Anchor `page_results` to `document_pages` (FK or service check) | `DEF-B03-07`, `F-B03-08` | Vongvechika | `D5` review |
| 5 | Add `CHECK`-drift detection and constraint-name assertions | `DEF-B04-02`, `DEF-B04-04`, `DEF-B02-08` | Vongvechika | **implemented + verified 2026-12-08** (B04-R02/R03; `evidence-index/2026-12-08-B04-R05-pytest.md`) |
| 6 | Single URL guard that rejects async drivers | `DEF-B02-01` | Vongvechika | `B-06` |
| 7 | Wire a startup readiness probe / health check | `DEF-B02-05` | Kimheang | `#56`/`#57` — **UNVERIFIED** |
| 8 | Add a connect timeout for requests and worker connections | `DEF-B02-06` | Vongvechika | `D04` review |
| 9 | CI with a PostgreSQL service container | `DEF-B04-07`, `B-08` | Kimheang | `#57` |
| 10 | Table-driven negative matrix for the untested constraints | `DEF-B04-05`, `F-B03-03/07/12` | Vongvechika | after schema review |
| 11 | Tenant isolation in repositories + negative tests | all tenant findings | Vongvechika | `B-05` |
| 12 | P3 clean-ups: FK indexes, sha256/blank-key checks, name btrim, `page_count`, vocabulary constants, `is_system` | `DEF-B03-02..05,08..11` | Vongvechika | schema review |

## 6. Required teammate and supervisor approvals

| Approver | Approval needed | Blocks |
|---|---|---|
| **Kimheang** | `R-08` identity authorship; A02 contract answers (`B-05`); `D3` queue; `D5` output shape; idempotency header; `R-07` version contract; MIME policy; CI/deployment | any merge of B03, any B05 implementation, C/D phases |
| **Sokry** | SDD/data-dictionary consistency after schema review; index entry for `docs/09-implementation/` (`R-01`/`B-10`) | documentation discoverability |
| **Supervisor** | Academic authorisation for AI-assisted implementation (`B-09`) — still undocumented | claiming completion of B03+ |
| **Team** | `D1`, retention/deletion model, any new dependency | D/F/G phases |
| **Student** | Line-by-line understanding and the ability to defend the schema | academic readiness (not a technical gate) |

No approval is inferred from a plan, a commit, or this review.

## 7. Independent authorized tasks that can continue

These depend on nothing above:

1. **Test hardening that does not change the schema** — the fixture guard (task 1), plus negative tests for constraints that already exist and are not under review (`accounts.name`, `roles.key`, `role_permissions.action`, `memberships.status`, folder self-parent, trashed-name reuse).
2. **Documentation** — keep these records current; prepare the Kimheang review request (already drafted, **unsent**); prepare option papers for `D3`/`D5` rather than decisions.
3. **Student study** — the defense questions at the end of `B02 §10`, `B03 §11.11`, `B04 §6`.
4. **Data-dictionary reconciliation from actual migrations** (`H05`) — factual, no approval needed, but must be labelled provisional until the schema is reviewed.
5. **Verification re-run** — after the fixture guard, re-run the existing 25 tests and record a fresh evidence file.

## 8. Next eligible implementation task under V2.0

**B04 hardening, slice 1** — inside Vongvechika's ownership, no schema or contract change, no unresolved decision required:

1. `DEF-B04-01`: make `tests/conftest.py` refuse to downgrade a database that is not explicitly declared disposable. **Implemented and verified 2026-12-08** per `backend/B04-R01-fixture-safety-spec-2026-12-08.md` — AI-assisted under `DEC-12` (`B-09` open): four-layer guard in `tests/db_guard.py`, 33 unit tests in `tests/test_db_guard.py`, guarded fixtures in `tests/conftest.py`, refusal runs A/B + happy run in `evidence-index/2026-12-08-B04-R01-pytest.md`.
2. `DEF-B04-04`: add constraint-name assertions (`T-B04-29`) so the corrected `AC-08` becomes testable. **Implemented and verified 2026-12-08** (B04-R02) — stable-name set plus full naming-convention conformance in `tests/test_constraint_catalog.py`.
3. Re-run the suite, record a new evidence file with date, command, environment and result. **Done 2026-12-08** (B04-R05) — `evidence-index/2026-12-08-B04-R05-pytest.md`: 64 passed, marker selections, no-DB runs; a guard index-classification defect found during the run was fixed and recorded there.

**Not eligible yet:** B05 implementation (`B-05`), any change to `0001`–`0003` (`B-04`/`R-08`), C02–C06 (`B-11`, `C01`/`B05`), D02–D07 (`D3`/`D5`), F-tasks (`D6`/`D7`), G/H staging work (`B-08`).

**Definition of done for that slice:** guard test proves the fixture aborts on a non-disposable URL; name assertions pass on PostgreSQL; evidence file records the actual run; this record and `PROGRESS.md` updated; no schema change. Student-authored review remains outstanding and must not be claimed.
