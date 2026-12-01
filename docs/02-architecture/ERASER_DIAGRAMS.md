# SmartOCR — Eraser Diagram Registry

**Status:** 20 proposed diagrams, created and indexed 2026-12-01. They are not proof of implementation, testing or supervisor approval.
**Eraser workspace:** https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4
**Owner:** Moeng Kimheang (architecture/API/security), Un Vongvechika (data/worker), Seab Sokry (student-authored SDD and thesis).

## Complete diagram registry

| ID | Diagram | Eraser diagram | GitHub source |
|---|---|---|---|
| ARC-01 | **Five Docker container system architecture** | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=OBMFn_rYJRYjmVkq3V2N&layout=canvas) | [Design source](SYSTEM_ARCHITECTURE.md) |
| ARC-02 | OCR job lifecycle | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=1RZHNSLjrz4ecctWeAfk&layout=canvas) | [Design source](OCR_PIPELINE.md) |
| ARC-03 | PostgreSQL ERD - candidate schema | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=5ywo2KD0aUViotoxvrbJ&layout=canvas) | [Design source](DATABASE_DESIGN.md) |
| ARC-04 | Secure OCR submission sequence | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=NpEhytPL6SM9wmtnspjk&layout=canvas) | [Design source](API_DESIGN.md) |
| ARC-05 | Actors and use cases | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=bQ6PaGFWnt--r4tJ4NNp&layout=canvas) | [Design source](../01-project/REQUIREMENTS.md) |
| ARC-06 | Module architecture and team ownership | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=_fqh9vg_7wnzOBWCRY7b&layout=canvas) | [Design source](SYSTEM_ARCHITECTURE.md) |
| ARC-07 | Deployment topology | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=_6yUch0FylVa8lRNRjZT&layout=canvas) | [Design source](../05-devops/DEPLOYMENT.md) |
| ARC-08 | Security trust boundaries | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=V66VkqeTWNduC_Fg06J_&layout=canvas) | [Design source](../04-security/SECURITY_DESIGN.md) |
| ARC-09 | OIDC login and authorization sequence | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=SfZN3IiaDx8eTq4LtPSx&layout=canvas) | [Design source](../04-security/API_SECURITY.md) |
| ARC-10 | Developer API key and quota sequence | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=A6nJp2b5phJ7pIVs4Tb6&layout=canvas) | [Design source](API_DESIGN.md) |
| ARC-11 | Document CRUD/search/correction workflow | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=zmY2dXfIYPhkLvsGgh3z&layout=canvas) | [Design source](../03-development/MODULE_SPECIFICATIONS.md) |
| ARC-12 | Classification and structured extraction | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=LmFmcnQF4RduG05gT9el&layout=canvas) | [Design source](../03-development/MODULE_SPECIFICATIONS.md) |
| ARC-13 | Analytics, reporting and export | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=9CGAMvx6WiZ83Vnx_JRk&layout=canvas) | [Design source](../01-project/REQUIREMENTS.md) |
| ARC-14 | CI/CD, backup and recovery | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=vQRxf3dpLl1k3XoV149a&layout=canvas) | [Design source](../05-devops/BACKUP_RECOVERY.md) |
| ARC-15 | OCR evaluation and research | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=65wEnzAuwiDpMnnPZq8z&layout=canvas) | [Design source](../06-testing/OCR_EVALUATION.md) |
| ARC-16 | Accounts, roles and permission isolation | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=pUoxa46RCvn9md09ojnj&layout=canvas) | [Design source](../04-security/SECURITY_DESIGN.md) |
| ARC-17 | Optional AI assistant retrieval | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=kLy2sX93No9vx6bL64Fr&layout=canvas) | [Design source](../03-development/MODULE_SPECIFICATIONS.md) |

| ARC-18 | Context DFD — Level 0 | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=VOrYAfHfeTh85qS5TpKz&layout=canvas) | [Requirements](../01-project/REQUIREMENTS.md) |
| ARC-19 | Processing/data stores DFD — Level 1 | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=jOIYP2W7FjlyEbrpbAcq&layout=canvas) | [System architecture](SYSTEM_ARCHITECTURE.md) |
| ARC-20 | OCR job state transitions | [Open in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=MY_cPU0zQ_A5Dt8OZfuA&layout=canvas) | [OCR pipeline](OCR_PIPELINE.md) |

## Main deployment diagram: five containers only
The main ARC-01 diagram was simplified to **exactly five Docker containers**: Nginx, Next.js, FastAPI, OCR worker and PostgreSQL. Cloudflare R2, Vast.ai GPU inference and the undecided OIDC provider are **external services, not Docker containers**. The queue choice is not finalized and must respect the five-container limit. The remaining diagrams describe separate functional views, **not additional deployed containers**.

## Diagram coverage
- **Architecture**: ARC-01, 06, 07.
- **Workflow**: ARC-02, 04, 11, 12, 13, 14, 15.
- **Database**: ARC-03 candidate ERD; final normalized ERD/migrations pending.
- **Security and external API**: ARC-08, 09, 10, 16.
- **Actors and UX**: ARC-05.
- **Optional future features**: ARC-17 (AI assistant).
- **Data flow & state**: ARC-18/19 (DFD 0/1), ARC-20 (OCR job state machine).

## Instructions for GitHub MCP and Eraser agents
1. Read `AGENTS.md` and the relevant [GitHub architecture](SYSTEM_ARCHITECTURE.md), [SRS](../01-project/REQUIREMENTS.md), [API design](API_DESIGN.md) or [ERD](DATABASE_DESIGN.md).
2. Read Eraser diagram through the connected app before changing it. Do not infer deployed architecture solely from a proposed diagram.
3. Plan a scoped change linked to a GitHub issue and student owner. Kimheang controls APIs/security/inference/DevOps; Vongvechika controls data/services/worker; Sokry maintains student-authored academic evidence.
4. Update diagram and GitHub technical specification with peer-reviewed changes. Then update the [Google Docs SDD](https://docs.google.com/document/d/1Um01HfIaRB1uBNZ8CMVxq1q5etyvnVNSiqVYZJYnXvk/edit) diagram references.
5. GitHub ↔ Eraser ↔ Google Docs are **linked by URLs; no automatic live bidirectional sync is configured**.
6. Keep restricted workspace access, protect research dataset/credentials and record actual evidence.
7. The university's restrictions on full-system/full-thesis AI generation remain applicable.

## Pending supervisor and engineering decisions
- OIDC provider, identity/session design, queued-work technology, GPU model setup and support for Khmer, content limits, retention, account boundaries and backup goals.
- Approved final use-case narratives and diagrams; conceptual/logical/physical schema, 3NF/data dictionary and tested migration proof.
- Actual source implementation and deployment validation, verified security/API tests and measured CER/WER/F1/SUS results.
- Diagram publication quality and placement/captions in the final thesis.
