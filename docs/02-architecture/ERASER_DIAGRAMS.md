# SmartOCR — Live Eraser Design Registry (18 Diagrams)

**Verified:** 2026-12-01 against the live Eraser workspace. **Status:** Proposed production-oriented design only, not implemented, deployed, tested or supervisor approved.

**Workspace:** https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4

## Cross-system diagrams

| Diagram | Type | Live link |
|---|---|---|
| Container architecture (five containers) | Freeform | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=EBiovuZ30Z97Dcwnm6M9w&layout=canvas) |
| PostgreSQL logical ERD (17 candidate tables) | ERD | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=nQ-sDpM_u9DzM4YWQHykf&layout=canvas) |
| Document-processing interactions | Sequence | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=z7FTmow9jBGEtiTjjeviF&layout=canvas) |
| Eight-layer API security | BPMN | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=4lTyWxnlqBb8fztrO6Y4j&layout=canvas) |
| Testing, UAT and operations lifecycle | Flowchart | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=y6DYJKWh4viAuJefnucz&layout=canvas) |

## Feature flowcharts — all vertical and color coded

| Requirement | Feature | Live flowchart |
|---|---|---|
| FR-01 | Document upload | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=1Wok7Ln995znAr3A54DM&layout=canvas) |
| FR-02 | OCR async jobs | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=FdFPSTYc_hVkml-Vdf-E&layout=canvas) |
| FR-03 | Preview and correction | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=ZiWprLvGaD_oEovJ8jH5&layout=canvas) |
| FR-04 | Classification | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=2mfcS5IlcRbcInMDQTpB&layout=canvas) |
| FR-05 | Structured extraction | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=ftu2UEOkyom_JLjsAFCC&layout=canvas) |
| FR-06 | AI assistant (optional) | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=N3_TKtwDccXoypZvv488&layout=canvas) |
| FR-07 | Document management | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=HYEz9ZuWbegwY64F59-R&layout=canvas) |
| FR-08 | CSV/XLSX/PDF export | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=w-jKpCDPPtWPs99bae18&layout=canvas) |
| FR-09 | Reporting dashboard | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=Teq4Z7bXmdilN5YnxeAc&layout=canvas) |
| FR-10 | OIDC and RBAC | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=QgJl22lWQ1uBg9aGOsZw&layout=canvas) |
| FR-11 | Developer credentials | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=skInGT_rpriTSyApy58v&layout=canvas) |
| FR-12 | Public OCR API | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=vI9d4qAbqtcv8tUwf6MP&layout=canvas) |
| FR-13 | Deployment and recovery | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=KJKmufxjXqgTyepZnYXZ&layout=canvas) |

## Core design rules
- **Five application VPS Docker containers:** Nginx, Next.js, FastAPI, OCR worker, PostgreSQL. Cloudflare R2, external OIDC provider and Vast.ai/vLLM/dots.mOCR are external services. Job-broker implementation remains undecided.
- Every HTTP route and corresponding database/domain service enforces tenant/account identity, role, resource ownership and operation. Developer OCR API keys cannot manage API keys.
- Async OCR requires idempotent queue records, atomic claims, bounded retries/lease recovery, per-page provenance, explicit failed states and authorized status/result access.
- Documents require content inspection, private R2 objects and reconciliation/deferred cleanup for DB-object consistency.
- Database schema is a **candidate** logical ERD: actual unique/FK/CHECK/index constraints, migration decisions, timezones and safe quota updates must be reviewed against real PostgreSQL.
- Deployment requires CI, staging smoke/security/migration checks, approved release, encrypted/off-host backup and **tested isolated restore**. Never blindly roll back a deployed database migration.
- Do not claim Khmer OCR quality, throughput, response-time SLAs or approved production readiness without measured reproducible test evidence.

## Verification and next gates
The Eraser **diagram definitions rendered as SVG** on 2026-12-01. Rendering confirms syntax only. Before marking a requirement verified: inspect actual code/migrations and deployed Compose; execute unit/integration/E2E/security tests, cross-tenant/abuse tests, OCR CER/WER and field F1 on consented Khmer/English data, UAT evidence, load/resource tests, R2/DB restore drill, and get supervisor/release approval.

**Owners:** Moeng Kimheang—Next.js, all HTTP API/security, GPU gateway, DevOps. Un Vongvechika—PostgreSQL, services, storage, OCR worker. Seab Sokry—student-authored SRS/SDD, UAT and evidence coordination. 

**Reference:** [Requirements](../01-project/REQUIREMENTS.md) · [Module specifications](../03-development/MODULE_SPECIFICATIONS.md) · [System architecture](SYSTEM_ARCHITECTURE.md) · [API security](../04-security/API_SECURITY.md) · [Testing strategy](../06-testing/TEST_STRATEGY.md).
