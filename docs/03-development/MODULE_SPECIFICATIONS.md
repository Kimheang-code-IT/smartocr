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

## Separate per-feature flowcharts in Eraser (2026-12-01)

Every proposed FR-01–FR-13 now has an individual flowchart with a happy path, applicable permission checks, decisions and error/recovery branches. These are design proposals, not verified implementation or test results.

| Requirement | Feature | Eraser flowchart |
|---|---|---|
| FR-01 | Document Upload | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=1Wok7Ln995znAr3A54DM&layout=canvas) |
| FR-02 | Asynchronous OCR | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=FdFPSTYc_hVkml-Vdf-E&layout=canvas) |
| FR-03 | Preview and Correction | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=ZiWprLvGaD_oEovJ8jH5&layout=canvas) |
| FR-04 | Document Classification | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=2mfcS5IlcRbcInMDQTpB&layout=canvas) |
| FR-05 | Structured Field Extraction | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=ftu2UEOkyom_JLjsAFCC&layout=canvas) |
| FR-06 | Optional AI Assistant | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=N3_TKtwDccXoypZvv488&layout=canvas) |
| FR-07 | Document Management | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=HYEz9ZuWbegwY64F59-R&layout=canvas) |
| FR-08 | CSV / Excel / PDF Exports | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=w-jKpCDPPtWPs99bae18&layout=canvas) |
| FR-09 | Dashboard and Reporting | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=Teq4Z7bXmdilN5YnxeAc&layout=canvas) |
| FR-10 | OIDC and RBAC | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=QgJl22lWQ1uBg9aGOsZw&layout=canvas) |
| FR-11 | Developer Portal | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=skInGT_rpriTSyApy58v&layout=canvas) |
| FR-12 | Public OCR API | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=vI9d4qAbqtcv8tUwf6MP&layout=canvas) |
| FR-13 | Deployment and Recovery | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=KJKmufxjXqgTyepZnYXZ&layout=canvas) |

Owners and scope remain defined by the canonical requirements register above. FR-06 is a **stretch / optional** assistant feature; its model choice and permissions remain pending. A diagram does not replace requirements acceptance, API contracts, migration review, negative/security tests or supervisor sign-off.
