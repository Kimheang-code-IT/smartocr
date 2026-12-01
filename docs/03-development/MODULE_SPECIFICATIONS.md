# SmartOCR — Module Specifications

**Status:** Proposed behavior register; link implementation evidence later
**Owner:** All three, coordinated by Sokry
**Canonical feature IDs:** [FR-01–FR-13](../01-project/REQUIREMENTS.md)

## Module acceptance matrix
| Module | Responsible boundaries | Expected behaviors | Critical checks |
|---|---|---|---|
| Identity/user | Kimheang API/security; Vongvechika user service | OIDC login, role management, sign-out | token expiry, 401/403, cross-account |
| Document upload | Kimheang API; Vongvechika R2/storage service | valid image/PDF, private storage, metadata | file spoofing, oversize, inaccessible private bytes |
| OCR jobs | Kimheang inference/API; Vongvechika worker | queue, status, retry, result | lost job, GPU outage, duplicate request |
| Review/correction | Kimheang UI/API; Vongvechika persistence | preview pages, correction history | unauthorized edit, conflicting revisions |
| Classification | Kimheang endpoint; Vongvechika field service | type/category metadata | unknown type, invalid schema |
| Extraction | Both | structured invoice/receipt/form fields | malformed dates/currency, low confidence |
| Search/filters | Kimheang API/UI; Vongvechika query service | pagination, date/category/text search | injection, empty results, cross-account |
| Reporting | Kimheang exports; Vongvechika aggregates | charts, filtered CSV/Excel/PDF | reconciliation and authorization |
| API developer | Kimheang all routes & API security | API keys, usage, quota, docs | revoked keys, quotas, replay/abuse |
| AI assistant (stretch) | Kimheang model API; Vongvechika retrieval | document Q&A/summary/translation | permission and hallucination handling |

## Specification template for each module
1. Linked FR identifier, GitHub issue and accountable owner.
2. Actors, preconditions, assumptions and inputs.
3. Happy path and state transitions.
4. Validation rules, errors, concurrency/edge cases.
5. Persistence and audit effects.
6. API interface examples, if applicable.
7. Unit/integration/security and UAT cases.
8. Evidence required for Done and supervisor review.

## Scope freeze
MVP must be measured against Week 11 academic ≥60% checkpoint; define a *feature matrix* with weighted core workflows and supervisor sign-off. AI assistant and advanced analytics may remain lower priority until core document OCR and security pass.

[Backend workstream details](../BACKEND_WORKSTREAMS.md) · [API design](../02-architecture/API_DESIGN.md)
