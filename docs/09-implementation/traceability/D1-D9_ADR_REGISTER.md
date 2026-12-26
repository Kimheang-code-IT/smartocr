# A05 — D1–D9 Decision / ADR Register

## 1. Identification

| Field | Value |
|---|---|
| Record ID | A05 |
| Title | Decision register for D1–D9: affected artifacts, owners, required evidence |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-04 |
| Issue / requirement | #49–#58 (backend) — issue text **UNVERIFIED**; D1–D9 originate in the outer `GAP_ANALYSIS_AND_PLAN.md:13-23` |
| Phase / week | P3, design/decision |
| Status (design) | **Proposed register** — no decision is made here |
| Status (implementation) | Not applicable |
| Status (verification) | Not run — a register is not testable |
| Branch / commit / PR | None (`B-02`) |
| Reviewer | Team + supervisor; Kimheang for D2–D6 interfaces, Sokry for D9 records |

**Scope:** one entry per open decision: context, options as already documented, the exact artifacts it blocks, the work that can continue, the decision owner, and the evidence required to close it.
**Non-scope:** choosing an option, promoting a proposal, or creating an ADR before the decision exists.

> **Rule:** an ADR is written **after** a decision is made, not before. Until then these are open decisions with a status of `Open`, not "Deferred" and not "Approved".

---

## 2. Why a separate register

A01 §9 recorded *whether each decision affects the audit*. A03/A04 now show *which table or service* each decision blocks. That mapping did not exist before, and without it every session re-asks the same questions. This register is the single place to check before asking.

It does **not** replace `traceability/BLOCKERS_AND_DECISIONS.md` (personal workflow decisions) or the team's future ADR set. It links them.

---

## 3. Register

### D1 — Ownership reconciliation

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | The proposal's role map and the repository's 2026-12-01 role map differ; academic integrity requires each member to defend their own code. `TEAM_ROLES.md:7-13` states a confirmed split; `GAP_ANALYSIS_AND_PLAN.md:15` records the conflict. |
| Options already documented | One agreed role matrix; give Sokry a real code area (e.g. frontend modules + E2E) if the proposal role is honoured |
| Blocks in this workstream | Who authors `accounts`/`users`/`roles`/`memberships` models and migrations (`F-A03-01`, `R-08`); role vocabulary mapping (`Q14`, `M-12`) |
| Does **not** block | `documents`/`ocr` schema shape, storage port, worker design |
| Owner | Team + supervisor |
| Evidence to close | Signed/recorded role matrix; named author per table/module; contribution matrix entry |
| ADR to write on decision | `ADR-001 Ownership and module authorship` |

### D2 — Monolithic-layered vs five containers

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | Proposal checks "monolithic-layered"; architecture diagrams show five containers. They can coexist as one modular application deployed as separate containers. |
| Options already documented | (a) modular monolith packaged into five deployment units; (b) true microservices; (c) single container (rejected by the diagrams) |
| Blocks | Worker packaging and whether the worker imports `backend/app/` or is a separate package; deployment topology in `FR-13` |
| Does **not** block | Logical schema, service interfaces, migration design |
| Owner | Kimheang (architecture) + supervisor |
| Evidence to close | ADR with the container list and why no sixth service is introduced; correct the proposal checkbox or the diagram, not both silently |
| ADR to write | `ADR-002 Deployment topology` |

### D3 — Queue / worker mechanism

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | A broker (Celery/RQ) adds a sixth container. PostgreSQL-backed claiming keeps five. |
| Options already documented | `SELECT … FOR UPDATE SKIP LOCKED`; `pgmq`; `procrastinate`; approved external broker |
| Blocks | `ocr_jobs` claim columns/index (`A03 §8` partial index on `status, next_retry_at`), lease semantics, `D03`/`D06` |
| Does **not** block | `ocr_jobs` core columns, attempt history, result tables |
| Owner | Kimheang + Vongvechika (technical), team for the container decision |
| Evidence to close | ADR naming the mechanism; a concurrency test plan proving single claim per job |
| ADR to write | `ADR-003 Queue mechanism`: **drafted 2026-12-15 as Proposed** (`ADR-003-queue-mechanism.md`), recommending PostgreSQL `SKIP LOCKED`; **not approved**, status stays Open. **2026-12-23:** built on the owner's approval (`DEC-32`); no team or supervisor approval recorded, so the status stays Open |

### D4 — OIDC identity provider

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | Provider undecided; identity token vs access token distinction required (`API_SECURITY.md:7`). |
| Options already documented | Self-hosted (Keycloak, SuperTokens) vs managed (Auth0, Clerk, Google Workspace); a prior SuperTokens/Clerk bake-off exists but was not run for SmartOCR |
| Blocks | `users.oidc_subject` semantics, session/refresh-token tables (excluded from A03 §12), role claims; `FR-10` |
| Does **not** block | `account_id`/`user_id` shape in `ActorContext` (A02 §4) |
| Owner | Kimheang |
| Evidence to close | ADR + a login/logout test against the chosen provider |
| ADR to write | `ADR-004 Identity provider` |

### D5 — OCR output contract

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | The correction UI, search and evaluation depend on what dots.mOCR actually returns. No measured output exists. |
| Options already documented | Per-page text; bounding boxes; confidence; language tags; table/structure output; model revision |
| Blocks | `page_results.confidence`/`model_revision`, `document_languages` (`M-06`), `needs_review` threshold, `E01`/`E02` |
| Does **not** block | `page_results.raw_text`/`normalized_text`, job lifecycle, attempt model |
| Owner | Kimheang (inference) + evidence from model runs |
| Evidence to close | A captured, versioned sample response from the real model, plus an explicit "unknown/absent" list |
| ADR to write | `ADR-005 OCR result contract` |

### D6 — Search method

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | Khmer segmentation makes plain FTS uncertain. |
| Options already documented | PostgreSQL FTS; `pg_trgm`; external index |
| Blocks | Search index choice for `F04`; query service implementation |
| Does **not** block | `documents.name`/`content_sha256` columns, basic filters by folder/date/status |
| Owner | Vongvechika + Kimheang; small retrieval experiment required |
| Evidence to close | ADR + measured retrieval results on consented Khmer/English samples (`D9` boundary) |
| ADR to write | `ADR-006 Search strategy` |

### D7 — Classification scope

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | The proposal claims classification; no diagram shows a classification stage. |
| Options already documented | Add it as an explicit pipeline step with a model/rule and evaluation, or remove the claim |
| Blocks | `documents.category` nullability/check, `document_types`/`document_classifications` tables, `FR-04`, `F03` |
| Does **not** block | Everything in `FR-01/02/03/07` — the core demo path does not need categories |
| Owner | Team + supervisor |
| Evidence to close | Scope decision in the SRS + supervisor acknowledgement |
| ADR to write | `ADR-007 Classification scope` |

### D8 — Storage-efficiency metric

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | The proposal promises reduced storage but no formula exists. |
| Options already documented | e.g. `(bytes of duplicate originals avoided + compressed/derived storage saved) / bytes uploaded`, on a fixed test set |
| Blocks | Whether `documents.content_sha256` is unique per account (dedupe) or only indexed; the evaluation method |
| Does **not** block | Storing the hash itself, which is useful for integrity regardless |
| Owner | Vongvechika (metric) + supervisor (acceptance) |
| Evidence to close | Metric definition + measured value on a fixed corpus, or an explicit decision to drop the claim |
| ADR to write | `ADR-008 Storage efficiency metric` |

### D9 — Data source and consent

| Field | Value |
|---|---|
| Status | **Open** (`B-07`) |
| Context | Real documents need permission; evaluation needs a documented dataset. |
| Options already documented | Synthetic; consented internal; public dataset; a mix |
| Blocks | Any real-document ingestion, OCR metrics (`H03`), UAT evidence (`H04`), fixtures beyond synthetic |
| Does **not** block | Schema/service design, synthetic-fixture test planning |
| Owner | Supervisor + team |
| Evidence to close | Written consent/NDA or a documented synthetic-only decision; retention rule |
| ADR to write | `ADR-009 Dataset consent and retention` |

---

## 4. Impact summary

| Decision | Tables directly affected | Services affected | Roadmap tasks blocked |
|---|---|---|---|
| D1 | `accounts`, `users`, `roles`, `memberships` | auth, users | B01 authorship, A04 review |
| D2 | none (packaging) | worker entrypoint | B02, D03 |
| D3 | `ocr_jobs` (claim index, lease) | ocr, worker | D03, D06 |
| D4 | `users`, sessions (excluded) | auth | FR-10, E2 |
| D5 | `page_results`, `document_languages` | ocr, extraction | E01, E02, F02 |
| D6 | none yet (index to be chosen) | search/reporting | F04 |
| D7 | `documents.category`, classification tables (excluded) | classification | F03 |
| D8 | `documents.content_sha256` uniqueness | documents | C01, evaluation |
| D9 | none (data) | — | H03, H04, E/H evidence |

---

## 5. What continues while all nine are open

- A03/A04 reviews and corrections within the agreed entity set.
- `documents`, `folders`, `ocr_jobs`, `page_results`, `corrections`, `api_keys`, `audit_events` column design (no D-dependent columns).
- Service interface review (A02) and test planning (B04/H01).
- Synthetic-fixture and migration test design.
- Documentation, traceability and SDD inputs.

**Stops only where a decision is required:** physical schema approval (`B-04`), migration authoring (`B-03`), real classification tables, session tables, search index, and any real-document ingestion.

---

## 6. Acceptance result

| ID | Criterion | Result |
|---|---|---|
| AC-01 | D1–D9 each have context, options, owner and evidence-to-close | Met — §3 |
| AC-02 | Each decision mapped to concrete tables/services/tasks | Met — §4 |
| AC-03 | No decision promoted or pre-selected | Met — all `Open` |
| AC-04 | Work that can continue is stated | Met — §5 |
| AC-05 | ADR title reserved for each future decision | Met — §3 |
| AC-06 | Register linked from the blocker record | Met — updated `BLOCKERS_AND_DECISIONS.md` |

**Status:** Register **Proposed** · no decision resolved · verification not applicable.

---

## 7. Next step

Team/supervisor session to close D1, D2, D3, D4 and D7 first — those five unblock the largest share of Phase B. D5 and D6 need evidence from the model and a retrieval experiment, so they cannot be closed in a meeting alone. Write each ADR only when the decision is actually recorded.
