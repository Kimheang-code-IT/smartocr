# SmartOCR — Five Detailed Eraser System Diagrams

**Status:** Historical five-section index, with the live Diagram 03 module workflow recreated and verified on 2026-12-01. Their content is **proposed design**, not demonstrated application code, test success or supervisor-approved thesis material.

**Workspace:** https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4

## Five design subject areas (some former links may no longer exist)

| Diagram | Scope and coverage | Eraser | Engineering references |
|---|---|---|---|
| **01 System Architecture** | Exactly five Docker containers (Nginx, Next.js, FastAPI, OCR Worker, PostgreSQL); team ownership, deployment, external R2, Vast.ai and OIDC | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=m4UcbMRezslyrv3ajH68&layout=canvas) | [Architecture](SYSTEM_ARCHITECTURE.md), [Deployment](../05-devops/DEPLOYMENT.md) |
| **02 Database and Data Flow** | Candidate ERD and relationships, DFD Level 0/1, OCR job states/transactions | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=e37WBvwFu7Jb_TZdMcGb&layout=canvas) | [DB design](DATABASE_DESIGN.md), [OCR pipeline](OCR_PIPELINE.md) |
| **03 Business Workflows** | File upload, OCR inference, review/corrections, classification/fields, CRUD, search and exports | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=Qt2NUTZgYGH-ZzUH1Klo&layout=canvas) | [Module specifications](../03-development/MODULE_SPECIFICATIONS.md), [Requirements](../01-project/REQUIREMENTS.md) |
| **04 Security and APIs** | OIDC, RBAC, account isolation, developer API keys, quota/rate limits, REST contracts, audits | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=4oHtDdCIpJMf3Hlpgyrq&layout=canvas) | [API design](API_DESIGN.md), [Security](../04-security/API_SECURITY.md) |
| **05 Testing and Operations** | CER/WER/F1, UAT/SUS, integration/security tests, CI/CD, staging/deployment, backup and recovery | [Open](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=y6DYJKWh4viAuJefnucz&layout=canvas) | [Testing](../06-testing/TEST_STRATEGY.md), [OCR evaluation](../06-testing/OCR_EVALUATION.md) |

## Scope clarification

**Five diagrams** are design categories. The **System Architecture** diagram has exactly five deployment container nodes. Cloudflare R2, Vast.ai GPU/vLLM and the selected OIDC provider are described as external integrations, **not additional Docker containers**. No new message broker/container is approved; worker queue technology is undecided.

## Team ownership

- **Moeng Kimheang**: frontend, all API endpoints/security, model/inference deployment and DevOps.
- **Un Vongvechika**: PostgreSQL, migrations, domain services, workers and storage service.
- **Seab Sokry**: student-authored SRS/SDD, testing and research evidence, academic submission management.

## Review and agent instructions

1. Read `AGENTS.md`, canonical GitHub requirement/issue and the live Eraser diagram.
2. A proposed diagram is **not** an implemented/tested feature; check actual source and evidence.
3. Update one of these five diagrams rather than adding redundant diagrams unless the team approves a change to the five-diagram structure.
4. Maintain a matching reviewed GitHub change and student-authored [Google Docs SDD](https://docs.google.com/document/d/1Um01HfIaRB1uBNZ8CMVxq1q5etyvnVNSiqVYZJYnXvk/edit).
5. No automated bidirectional sync between GitHub, Eraser and Google Docs is configured. Protect sensitive/consented research materials and respect FST AI restrictions.

## Remaining SDD work

Final 3NF migration/physical ERD validation; supervisor-approved UML notation/figure labels; documented API request/response schemas; actual identity provider and queue selection; measured OCR benchmarks and security tests; UAT/SUS findings and production proof. Diagrams are editable source material for students to refine.

## Live workspace note (2026-12-01)

The former Diagram 03 ID `5OuqAGb8GbQaUxVjgFlW` was **already missing** on inspection. Its replacement is [SmartOCR Module Workflows](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=Qt2NUTZgYGH-ZzUH1Klo&layout=canvas), covering 12 module groups, all FR-01–FR-13, normal/error/retry paths and team responsibilities. It was newly created without deleting any diagram. The live Eraser file currently has seven diagrams, including a Freeform architecture, native ERD and sequence diagram. Treat other older IDs in this registry as unverified until checked against Eraser.
