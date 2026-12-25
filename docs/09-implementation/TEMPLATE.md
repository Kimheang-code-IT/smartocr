# Implementation Record Template

Copy this file into the appropriate subdirectory, rename it
`<ID>-<slug>-<YYYY-MM-DD>.md`, and delete the guidance rows that do not apply.
Do not leave placeholder text in a completed record.

---

## 1. Identification

| Field | Value |
|---|---|
| Record ID | e.g. `A01`, `B03`, `D04` |
| Title | |
| Owner | Un Vongvechika (@Ladychka) |
| Date | |
| Issue / requirement | e.g. `#50`, `FR-02` — mark `UNVERIFIED` if not read directly |
| Phase / week | e.g. P4 / Week 9 |
| Status (design) | Proposed / Approved / Rejected / Deferred / Superseded |
| Status (implementation) | Not started / In progress / Implemented / Blocked |
| Status (verification) | Not run / Partial / Failed / Passed for stated tests / Verified |
| Branch / commit / PR | |
| Reviewer | |

## 2. Problem and objective

- Problem being solved, observed symptoms or requirement being implemented.
- Objective in one or two sentences.
- Scope and explicit **non-scope**.
- Acceptance criteria (measurable).

## 3. Context and dependencies

- Files, issues and documents inspected (with paths).
- Dependencies on other owners (Kimheang: routes/security/inference; Sokry: documents).
- Open decisions (D1–D9) that affect this record, and how they were handled without resolving them.

## 4. Design

- Proposed vs actual design, and why they differ.
- Component responsibilities and data flow (step by step).
- Source references: file path and, where useful, class/function name.
- Alternatives considered and why rejected.
- Security implications: authorization point, tenant scoping, secret handling.
- Concurrency, transaction boundaries, idempotency.
- Failure modes and recovery.

## 5. Database impact

- Tables/columns/constraints/indexes/relationships added or changed.
- Normalization rationale (target 3NF) and any deliberate denormalization.
- Migration revision ID, upgrade, downgrade or documented irreversible step.
- Data dictionary updates (which document was updated, or `TBD` with reason).
- Backup/rollback implications.

## 6. Interfaces and contracts

- Service/repository interfaces added or changed (inputs, outputs, typed errors).
- Coordination needed with the API owner (Kimheang) and the status of that review.
- Contract tests added and what they assert.

## 7. Tests

| ID | Scenario | Type | Expected | Actual | Evidence |
|---|---|---|---|---|---|
| T-001 | | unit/integration/negative | | NOT RUN | |

- Exact commands executed, environment (OS, Python, PostgreSQL version), exit status.
- Tests written but not executed, and why.
- Tests that failed, with the real output, not a summary.

## 8. Decisions and approvals

- Links to ADR records in `traceability/` if applicable.
- What was decided, by whom, when; what is still pending.

## 9. Limitations and follow-up

- Known limitations, untested paths, accepted risks.
- Blockers with category (analysis / design approval / implementation / integration) and owner.
- Next concrete step.

## 10. Thesis capture
- Book section(s): (see `THESIS_CAPTURE.md`)
- Problem this solved, in one or two sentences:
- What was chosen, and the alternative that was rejected:
- Why:
- Figure or table to include, and its source file:
- Evidence: test names, exact command, date, result, commit:
- What does not work or was not tested:
- Who did what: student / AI-assisted / reviewed by (name, date):
- In my own words (student fills this in, 3 to 5 sentences):

---

# ADR Template (use inside `traceability/` or a dedicated decisions file)

| Field | Value |
|---|---|
| ADR ID | |
| Title | |
| Status | Proposed / Approved / Rejected / Deferred / Superseded |
| Date / decided by | |
| Context | Forces, constraints, open decisions (D1–D9) |
| Options considered | Option A / B / C with trade-offs |
| Decision | |
| Consequences | Positive, negative, follow-up work |
| Implementation / test references | |

# Bug Record Template

| Field | Value |
|---|---|
| Bug ID / date | |
| Symptom | What was observed, with the real error text |
| Reproduction | Exact steps / command |
| Expected vs actual | |
| Confirmed root cause | Separate from suspected cause; write `unknown` if unknown |
| Fix | What changed and why |
| Regression test | Test ID and result |
| Remaining risk | |
