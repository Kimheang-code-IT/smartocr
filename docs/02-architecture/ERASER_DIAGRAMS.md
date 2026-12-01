# SmartOCR — Eraser Five-Block System Design

**Status:** One current proposed overview diagram with exactly five visible blocks. Verified in Eraser on 2026-12-01. No production implementation, model benchmark, or supervisor sign-off is implied.

## Current Eraser diagram

**[Open SmartOCR — Five-Block System Design](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=HRfoDLrlzqLxz9Xiy3kf&layout=canvas)**

| Block | Scope | Main source |
|---|---|---|
| **01 — System Architecture** | Exactly five Docker containers (Nginx, Next.js, FastAPI, OCR Worker, PostgreSQL); ownership and deployment; external R2/Vast.ai/OIDC | [Architecture](SYSTEM_ARCHITECTURE.md) |
| **02 — Database and Data Flow** | Candidate ERD, DFD 0/1, OCR job states, result relationships | [Database design](DATABASE_DESIGN.md) |
| **03 — Business Workflows** | Upload, OCR, classification, correction, CRUD, search, reporting/export | [OCR pipeline](OCR_PIPELINE.md) and [Module specs](../03-development/MODULE_SPECIFICATIONS.md) |
| **04 — Security and APIs** | OIDC, RBAC, account isolation, API keys, quotas, rate limits and authorization | [API design](API_DESIGN.md), [Security](../04-security/SECURITY_DESIGN.md) |
| **05 — Testing and Operations** | CER/WER, field F1, API/security tests, UAT/SUS, CI/CD, backups/restore | [Test strategy](../06-testing/TEST_STRATEGY.md), [Deployment](../05-devops/DEPLOYMENT.md) |

**Clarification:** Five **visual blocks** in the overview and five **Docker containers** described inside Block 01. R2, Vast.ai/vLLM and the selected OIDC provider are external integrations, not extra Docker containers.

## Previous detailed diagrams

Earlier project documentation referenced a 20-diagram design suite. When checked during the 2026-12-01 redesign, the linked Eraser workspace listed **zero** diagrams. The previous diagram IDs must no longer be treated as verified, active Eraser URLs. No original diagrams were deleted by this redesign. Reconstruct specific detailed views only if needed and approved; this registry intentionally links one current five-block overview.

## Team ownership

- **Moeng Kimheang**: Frontend, all API routes/security, GPU integration and DevOps.
- **Un Vongvechika**: PostgreSQL, services, repositories, worker and storage persistence.
- **Seab Sokry**: Student-authored SRS/SDD, academic documents and test evidence.

## Agent and thesis instructions

1. Read `AGENTS.md`, this registry, and relevant GitHub source files before editing diagrams.
2. Check live Eraser content and do not infer implementation from a design proposal.
3. If a change is approved, update the Eraser diagram and review any matching GitHub architecture text via PR.
4. For the student-authored [Google Docs SDD](https://docs.google.com/document/d/1Um01HfIaRB1uBNZ8CMVxq1q5etyvnVNSiqVYZJYnXvk/edit), update citations and figure links to this current diagram after team review.
5. Cross-app references are manually maintained; no automatic synchronization is configured.
6. Respect the AUB/FST academic integrity rules and keep private documents/credentials out of diagrams.
