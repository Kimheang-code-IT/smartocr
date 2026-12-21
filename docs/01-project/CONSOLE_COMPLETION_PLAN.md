# SmartOCR — Console and system completion plan

Status: Proposed engineering review, 2026-12-21. Not approved scope or implementation evidence. Preserve FR-01–FR-13 in [requirements](REQUIREMENTS.md). Students own implementation; follow [academic rules](../../AGENTS.md).

## Scope and traceability
| Requirement | Proposed deliverable | Acceptance evidence |
|---|---|---|
| FR-01 | Secure image/PDF upload | MIME/content, size/page limits, private ownership tests |
| FR-02 | Async Khmer/English OCR | Real inference, bounded retry, persisted job states |
| FR-03 | Preview and correction | Raw result preserved; correction history |
| FR-04 | Classification | Held-out labeled evaluation |
| FR-05 | Structured extraction | Validated invoice/receipt/form fields |
| FR-06 | Optional assistant | Scoped answers, limitations, no cross-account leakage |
| FR-07 | Documents | CRUD, folders, search, filters, pagination, trash/restore |
| FR-08 | Export | Authorized TXT/JSON/CSV and approved Excel/PDF formats |
| FR-09 | Reports/usage | Reconcile aggregates to source records |
| FR-10 | Security | OIDC, roles, ownership, audit, negative tests |
| FR-11 | Developer console | One-time key reveal, rotation/revocation, quotas |
| FR-12 | Public API | Versioned OpenAPI, async jobs, errors and rate limits |
| FR-13 | Operations | Reproducible deployment, restore and rollback evidence |

## Delivery order
1. Audit actual develop branch, existing issues and tests; reconcile requirements and approve scope.
2. Review console UX and route mapping; preserve reusable frontend and mock adapter.
3. Establish identity, account isolation, database migrations and private storage.
4. Connect secure uploads, durable jobs, worker and real inference.
5. Add result review, corrections, classification and exports.
6. Integrate usage, reports, developer API and logs.
7. Run integration, negative security, OCR evaluation and recovery tests; stage deployment.
8. Conduct UAT/SUS and prepare student-authored defense evidence.

Kimheang owns frontend, HTTP API/security, inference and DevOps; Vongvechika owns persistence, domain services, worker and storage; Sokry coordinates documentation and testing evidence. Shared evaluation and review. Preserve existing academic 20-week roadmap and Week 11 checkpoint; do not invent calendar dates.

## Scope decisions
Members/organization roles require approval; billing is optional and no payment integration is assumed. Models page must reflect measured capabilities. OIDC provider, queue, retention, quotas, supported formats and GPU compatibility remain decisions. No fabricated accuracy or SLA. See [UI proposal](../03-development/CONSOLE_UI_SPEC.md), [integration review](../02-architecture/CONSOLE_INTEGRATION_REVIEW.md) and [verification](../06-testing/CONSOLE_ACCEPTANCE.md).
