# Backend thesis capture guide

**Owner:** Un Vongvechika (@Ladychka)
**Status:** Personal working guide, 23 Dec 2026. Section numbers follow the FST Operating Manual, pages 13 to 14.

Each backend task leaves behind the facts, figures and evidence the thesis book will need, so nothing has to be rebuilt at the end. This guide says what to capture and where existing material is. The student writes the thesis prose. This is not a progress, decision or evidence register: those are `PROGRESS.md`, `traceability/` and `evidence-index/`.

Contents: the routine · what already exists for each book section · which tasks feed each section · FST requirements to prove · what to capture by task · rules.

## The routine: one block per finished task

Fill in section 10 of the task's implementation record (it is in `TEMPLATE.md`). For a record written before 23 December, add the block at its end when the record is next opened. Do not create a separate file.

```markdown
## 10. Thesis capture
- Book section(s): (from the table below)
- Problem this solved, in one or two sentences:
- What was chosen, and the alternative that was rejected:
- Why:
- Figure or table to include, and its source file:
- Evidence: test names, exact command, date, result, commit:
- What does not work or was not tested:
- Who did what: student / AI-assisted / reviewed by (name, date):
- In my own words (student fills this in, 3 to 5 sentences):
```

A task is not finished while this block is missing. "In my own words" is always left empty by an AI agent.

## What already exists, by book section

Built up to 23 December. The code since B05 is AI-drafted and awaits the owner's line-by-line review; each record names its author. The schema is provisional. Paths are relative to this folder. "Write from" means read it, check it against the code, then write in your own words.

| Book section | Write from | Still missing |
|---|---|---|
| 1.4 Scope & Limitations | `backend/MVP-workflow-demo-2026-12-15.md` §6 and §7 (demonstration versus production) | Final scope decision on classification (D7) |
| 2.2 Related Technologies | `traceability/ADR-003-queue-mechanism.md` §2 and §3 (four queue options); `backend/B01-runtime-conventions-2026-12-07.md` §4 | Cited sources; storage and OCR model comparison |
| 3.2 Environment | `backend/B01-…` §4.1; environment lines in `evidence-index/2026-12-23-review-fixes-pytest.md` (Python 3.11.18, PostgreSQL 16.13) | Production server and GPU details |
| 3.4 Testing Strategy | `../../backend/tests/README.md`; `backend/B04-R01-fixture-safety-spec-2026-12-08.md`; `backend/ISO-repro-integration-2026-12-17.md` §2 | API, load and UAT strategy (shared) |
| 4.1 FRs & NFRs | `traceability/REQUIREMENT_TRACEABILITY.md` | It is dated 9 December. Update FR-01, 02, 07, 09 and 10 for the repositories and services built since |
| 4.2 Architecture | `backend/A02-service-interface-sheet-2026-12-03.md` §4 to §11; `backend/B05-S6-services-2026-12-15.md` §3 | Final diagram matching the code |
| 4.3 UML | Upload: `backend/C04-D01-E01-mechanisms-2026-12-09.md` §2.1. Job states: same file, §2.2. Worker: `backend/D05-worker-integration-2026-12-15.md` §1. Claim and recovery: `backend/D03-D04-D06-queue-worker-2026-12-23.md` §4 | The drawings. Draw them from the code, not from the 2 December diagrams |
| 4.4 Database | 3NF reasoning: `backend/A03-logical-model-2026-12-04.md` §10. Constraints: `backend/A04-schema-review-checklist-2026-12-04.md` §3 to §5. Real tables: migrations `0001` to `0004` (12 tables). Changes after review: `backend/B04-review-fixes-2026-12-23.md` §1 | ERD and data dictionary from the migrations. A03 lists 22 candidate entities, so do not copy its list as the built schema |
| 4.6 Data layer | `backend/B02-db-session-2026-12-07.md` §4; `backend/B05-S1-…` to `B05-S5-…` | Owner's explanation of each |
| 4.6 Documents and folders | `backend/B05-S3-…`, `B05-S4-…`; `evidence-index/2026-12-23-C05-folder-service-pytest.md` | Permanent deletion |
| 4.6 Storage | `backend/C02-C03-storage-intake-utilities-2026-12-09.md`; `backend/D05-…` §4 | Real R2 adapter. Current results use an in-memory fake |
| 4.6 OCR jobs | `backend/D03-D04-D06-queue-worker-2026-12-23.md` §4; `backend/D05-…` §1 and §2; `backend/B05-S5-…` | Real model and page renderer. Current results use a fake engine |
| 4.6 Results and reports | `backend/E02-results-reports-lifecycle-2026-12-15.md` §3 to §5 | Corrections, extracted fields, search, exports |
| 4.6 HTTP API, login, keys, administration | `backend/API-http-api-2026-12-25.md` §3 to §6 | Development version only. Figures and tables from before 25 December that say 12 tables, migration `0004` or "no API" are outdated |
| 4.6 Queue limits and trash retention | `backend/D07-trash-and-ocr-limits-2026-12-25.md` §3 | Only people empty the trash (`DEC-37`); text about automatic emptying is outdated. An attempt limit of 6300 s in older text is outdated (now 300 s) |
| 4.6 Connecting the frontend and the backend | `backend/API2-frontend-contract-2026-12-25.md` §3 and §4 | Development version only. Settings and rules are saved but not used. No mail or payment provider |
| 5.1 Test Setup | `evidence-index/2026-12-23-review-fixes-pytest.md` | A continuous integration run |
| 5.2 Test Results | Latest run, 23 December: 528 passed (312 unit, 216 database). Crash and recovery: `evidence-index/2026-12-23-D03-D06-queue-pytest.md`. Failure cases: `backend/MVP-…` §2. Account isolation: `backend/ISO-…` §1 | Re-run on the final commit. API and security tests. These numbers came from uncommitted code |
| 5.4 Discussion | Nothing measured yet | CER/WER, latency, query plans |
| 6.2 Challenges | Real defects with cause and fix: `F-INT-01` (whole file read before the size check, `C04-…` §12), `F-MVP-01` (missing file retried as an engine error, `MVP-…` §2), `F-ISO-01` (OCR text could be filed under the wrong document, `ISO-…` §1.2), review finding `R2` (a non-member could own documents in another account, `D05-…` §3) | Your own account of what was difficult |
| 6.3 Future work | "Limitations" section of every record | Choose the ones that matter |
| Defense Q&A | "Defence questions" in `B05-S2` to `B05-S6`, `D05`, `E02`, `ISO` §3.3 and `REVIEW-CHECKLIST-2026-12-23.md` | Your answers |

## Which tasks feed each book section

| Section in the FST manual | Backend material | Tasks that supply it |
|---|---|---|
| 1.4 Scope & Limitations | What the backend does and does not cover | A02, A05, I03 |
| 2.2 Related Technologies | PostgreSQL, SQLAlchemy, Alembic, object storage, job queues: why each was chosen | B01, B02, C02, D03 |
| 3.2 Hardware & Software Environment | Exact versions and machines used | B01, G02 |
| 3.4 System Testing Strategy | Unit and real-PostgreSQL tests, what is faked | B04, H01 |
| 4.1 FRs & NFRs | Backend requirements with their real IDs | A01, A02 |
| 4.2 System Architecture & Infrastructure | Layers, module boundaries, separate worker | A05, B05, D05 |
| 4.3 UML Diagrams | Upload, submission, claim, recovery and correction sequences; job states | C04, D01 to D06, E03 |
| 4.4 Data Modeling, ERD & Data Dictionary | Conceptual, logical and physical models, 3NF, constraints, indexes | A03, A04, B03, C01, E01, F02, H05 |
| 4.6 Implementation of Core Modules | Data layer, documents, storage, OCR jobs, results, search, reports | B02 to B05, C02 to C06, D02 to D06, E01 to E05, F01 to F06 |
| 5.1 Test Setup & Configuration | Test database, commands, commit, test data | B04, H01 |
| 5.2 Functional & Security Test Results | Test counts, account isolation, SQL injection, failure and recovery results | C04 to C06, D02 to D07, E05, G01 to G03, G05, H01, H02 |
| 5.3 UAT & SUS Analysis | Backend defects found during UAT (Sokry leads) | H04 |
| 5.4 Discussion of Findings | CER/WER, F1, latency, query timing and what they mean | F04, G02, H03 |
| 6.1 Summary of Achievements | Verified backend features only | I03 |
| 6.2 Challenges Encountered & Workarounds | Real problems, causes and fixes | All tasks |
| 6.3 Recommendations & Future Enhancements | Deferred and untested items | All tasks |
| Appendices | Important source code, data dictionary, runbook | B03, G03, G04, H05, I04 |

**Still to confirm with the supervisor.** Pages 12 to 14 of the manual require 6 chapters, but its scoring table on page 16 says 5 complete chapters. References may be IEEE or APA 7th on page 14, while page 16 scores IEEE. Until answered, this guide uses 6 chapters and IEEE.

## FST requirements the backend must be able to show

From the mandatory checklist (page 15) and the deliverables list (page 18).

| FST requirement | Where it is covered | Note |
|---|---|---|
| 3NF; foreign keys and cascading | A03, A04, B03 | |
| Complete CRUD for all core entities | C05, E03, E04 | List the core entities, then show each operation |
| Prepared statements against SQL injection | B05, H02 | Record a test, not only the use of SQLAlchemy |
| Pagination on large tables; multi-parameter search and date filter | C05, E04, F04 | |
| Dashboard data; PDF and Excel export | F05, F06 | Kimheang owns the endpoints and charts |
| System error logging | G04 | Shared with Kimheang |
| Password hashing (Bcrypt or Argon2) | Kimheang, D4 | With an external OIDC login the system stores no passwords. Ask the supervisor whether that satisfies this item |
| Database dump: schema and seed data as `.sql` | **No task in the plan** | Suggested as an extra item under I04, without a new task ID |
| Migrations and full commit history in the submission | B03, I03, I04 | |

## What to capture, by task

| Task | Figure or table | Facts and evidence that are hard to recover later |
|---|---|---|
| A01 | Table of requirements against starting state | Date and commit of the audit; contradictions found |
| A02 | Service operation table | Inputs, outputs, errors; what Kimheang agreed and when |
| A03 | ERD | Why each entity exists; 3NF walk-through using one invoice |
| A04 | Data dictionary | Reason for each unique, check and foreign key rule |
| A05 | Decision summary table | Alternatives, who decided, date |
| B01 | Tool and version table | Exact versions, and why each tool |
| B02 | Session and transaction lifecycle diagram | Sync or async choice; rollback test |
| B03 | Migration history table | Revision IDs, what each adds, whether it reverses |
| B04 | Constraint test table | Expected and actual result of each violation |
| B05 | Service, unit of work and repository diagram | Why commits belong to the service; one short code excerpt |
| C01 | Document metadata table | Why the filename and object key are separate |
| C02 | Storage interface diagram | Which results come from the fake and which from real R2 |
| C03 | Object key format example | Traversal, collision and Unicode filename cases |
| C04 | Upload sequence diagram and failure matrix | Result at each failure point; crash windows left open |
| C05 | Folder and trash rules table | Cross-account denial tests; cycle prevention |
| C06 | Orphan cleanup flowchart | Grace period and its reason; interrupted-run result |
| D01 | Job state diagram | Backend states mapped to frontend labels |
| D02 | Duplicate submission sequence | One-job-per-request test |
| D03 | Claim sequence and queue comparison table | D3 decision and reason; concurrent worker test |
| D04 | Retry timing table | Attempt limit, backoff values, terminal failure rule |
| D05 | Worker to inference diagram | Stub or real model; model version; real error cases |
| D06 | Crash recovery sequence | Late worker rejected; replay writes nothing twice |
| D07 | Screenshots of the full path | Date, commit, environment, measured time per page |
| E01 | Raw and normalized text example (Khmer and English) | Normalization rules; synthetic or consented sample only |
| E02 | Partial failure outcome table | Policy for some pages failing |
| E03 | Correction history example | Lost-update test |
| E04 | Document state transition table | Version and restore rules |
| E05 | Account isolation matrix | Each negative test and its result |
| F01 | Field contract table | Normalization of dates and currency; confidence meaning |
| F02 | Provenance diagram | Raw and corrected value for one field |
| F03 | Label table | Whether D7 approved the scope |
| F04 | Query plan before and after indexing | Row count, hardware, timings; Khmer search limits |
| F05 | Report metric definitions | Timezone rule; reconciliation test |
| F06 | Export feed field list | Paging and account scope test |
| G01 | Upgrade and rollback result table | Commands, duration, data checked |
| G02 | Load result chart | Hardware, pool size, worker count |
| G03 | Restore steps and result | Actual restore time and what was verified |
| G04 | Retention rules table | What is redacted from logs |
| G05 | Regression checklist | Defects found and fixed |
| H01 | Test summary by type | Counts, skipped tests, command, commit |
| H02 | Integration result table | GPU outage and authorization failures |
| H03 | CER/WER, F1 and latency tables | Sample size, consent, ground truth method, model version |
| H04 | Bug matrix | Real participant counts only |
| H05 | Final ERD and data dictionary | Differences from the first design, and why |
| I01 to I04 | Demo script, contribution register, runbook | What was shown live and what was deferred |

## Rules that protect the book

- Record a result only after running it. Mark planned, implemented and verified work differently.
- Label results from fakes, mocks and synthetic files.
- Record AI assistance honestly, per task. The manual (page 16, section 9.3) allows AI for finding ideas, debugging and English grammar. It forbids generating the whole thesis, or the whole system without understanding it, and says students must own all code and content.
- Be ready to explain every line. The committee audits code line by line, and a member who cannot explain their own code loses marks and can fail (pages 15 to 16). Individual Q&A is 15% of the grade.
- The supervisor confirmed on 23 December that AI use is disclosed in the thesis, with decision logs, review notes and test evidence (`DEC-28`). The "Who did what" line supplies that.
- Keep real documents, personal data, keys and private links out of figures and screenshots.
