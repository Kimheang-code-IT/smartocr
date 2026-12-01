# SmartOCR — Eraser Diagram Registry

**Status:** Proposed diagrams drafted in Eraser on 2026-12-01; not proof of an implemented/deployed system.
**Owner:** Moeng Kimheang (architecture and API/security), Un Vongvechika (data/worker), Seab Sokry (SDD diagrams and submission).
**Workspace:** https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4

## Diagram references
| ID | Diagram | URL | GitHub source to read first |
|---|---|---|---|
| ARC-01 | System architecture / boundaries | https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=OBMFn_rYJRYjmVkq3V2N&layout=canvas | [System architecture](SYSTEM_ARCHITECTURE.md) |
| ARC-02 | OCR upload → queue → inference workflow | https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=1RZHNSLjrz4ecctWeAfk&layout=canvas | [OCR pipeline](OCR_PIPELINE.md) |
| ARC-03 | Proposed PostgreSQL relational ERD | https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=5ywo2KD0aUViotoxvrbJ&layout=canvas | [Database design](DATABASE_DESIGN.md) |
| ARC-05 | Proposed actors and use cases | https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=bQ6PaGFWnt--r4tJ4NNp&layout=canvas | [Requirements](../01-project/REQUIREMENTS.md) |
| ARC-04 | Secure OCR upload/submission sequence | https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=NpEhytPL6SM9wmtnspjk&layout=canvas | [API design](API_DESIGN.md) |

## Revision guidance for GitHub MCP agents
1. Inspect this registry and the linked GitHub design source before making a diagram suggestion.
2. Read current Eraser diagram DSL through authorized Eraser connection where possible. **GitHub and Eraser are linked by references, not an automatic bidirectional synchronization.**
3. Use Eraser to update diagram and a reviewed GitHub PR to update text design. Do not silently overwrite either or claim a spec is implemented.
4. Update student-authored [Google Docs SDD](https://docs.google.com/document/d/1Um01HfIaRB1uBNZ8CMVxq1q5etyvnVNSiqVYZJYnXvk/edit) with accepted diagram links, figures and actual descriptions before final submission.
5. Keep Eraser link access restricted; add authorized team members through workspace access.
6. ERD includes **candidate tables**, not verified migrations. The queue, identity provider and model accuracy are not approved.

## Unresolved diagram work
- Detailed use-case narratives and complete activity/UML views, final conceptual/logical/physical DB ERDs and deployed architecture after implementation.
- Export SVG/PNG diagrams suitable for the final thesis and validate rendered size and legibility before submitting.
- Confirm scope against FST SDD guidelines and supervisor instruction.
