# SmartOCR — Requirements and Acceptance Register

**Status:** Proposed baseline, not yet formally approved
**Owner:** All members; documentation maintained by Sokry
**Canonical IDs:** FR-01 through FR-13 in [existing requirements baseline](../SMARTOCR_REQUIREMENTS.md). Preserve IDs rather than inventing a second conflicting list.

## Required capabilities
| ID | Feature | Minimum acceptance evidence |
|---|---|---|
| FR-01 | Image/PDF upload | Reject unsupported types/oversize files; private ownership |
| FR-02 | Asynchronous OCR | Valid job states; Khmer/English output; recoverable failures |
| FR-03 | Preview and correction | Editable text and stored edit history |
| FR-04 | Classification | Tested class labels and evaluation records |
| FR-05 | Structured fields | Validated invoice/receipt/form JSON fields |
| FR-06 | Optional AI assistant | Permission-scoped answers and documented limitations |
| FR-07 | Document management | CRUD/search/filter/pagination with ownership checks |
| FR-08 | Export | Filtered CSV/Excel/PDF only for authorized data |
| FR-09 | Reporting | Aggregates reconcile to authorized source data |
| FR-10 | User security | OIDC/sessions, roles and audit evidence |
| FR-11 | Developer management | Rotatable/revocable API credentials and quota history |
| FR-12 | Public OCR API | OpenAPI, async job endpoints, authentication and errors |
| FR-13 | Operations | Reproducible staging deploy, secrets and tested backup/restore |

## Nonfunctional requirements
Security: private-by-default objects, role + object ownership checks at API **and** data-service boundaries, input validation, rate limiting, safe queries, audit logs.
Reliability: bounded retries, idempotent jobs, outage handling, no silent failures.
Usability: responsive UI, loading/error/empty states, accessible controls.
Research: separate Khmer and English test results, reproducible CER/WER and field metrics.
Performance: collect measured baseline before setting targets; don't invent latency/accuracy SLAs.

## Requirement record template
- **ID, title, phase, owner, status (Proposed/Approved/Implemented/Verified)**
- Actor and user story; inputs/outputs; positive workflow
- Validation, failures, access rules, edge cases
- Dependencies and risks
- Tests with expected results and evidence links
- Related issue, code PR, design document and supervisor sign-off

## Change control
Only mark requirements Approved after team/supervisor agreement. Record material change decisions in [architecture decisions](../02-architecture/SYSTEM_ARCHITECTURE.md) and GitHub issue comments. Never mark Implemented/Verified based solely on a draft or agent claim.

[Detailed current requirement descriptions](../SMARTOCR_REQUIREMENTS.md) · [Module specs](../03-development/MODULE_SPECIFICATIONS.md)
