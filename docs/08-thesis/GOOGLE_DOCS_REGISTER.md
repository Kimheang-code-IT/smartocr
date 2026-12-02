# SmartOCR — Google Docs Thesis Submission Register

**Status:** Working academic documentation register reviewed 2026-12-01. The linked master thesis draft was reorganized and formatted, but no thesis or experimental results are approved or ready for submission.
**Coordinator:** Seab Sokry; engineering evidence by Moeng Kimheang and Un Vongvechika.
**Drive folder:** https://drive.google.com/drive/folders/10yZrg5wVVEpaezD7Ux7J9rsjiB6iHkpX

## Google Docs
| Item | Document | Status | Owner |
|---|---|---|---|
| DOC-00 | [Master thesis draft — original linked Doc](https://docs.google.com/document/d/1U3DKvtNhdbq3ZpKXTxvtQv3sqXKWoLtmYOaVy0uUkV8/edit) | Formatted **working draft**, 10 tabs incl. preserved original; no completed thesis claims | All / Sokry coordinates |
| DOC-01 | [FST-01 topic proposal and proposal defense working draft](https://docs.google.com/document/d/1AQ_zWHEh4rlhG9xvSRQkJo1XkmHEy22Oor_i60wXVBE/edit) | Draft; does not replace approved FST-01 form | Sokry |
| DOC-02 | [Software Requirements Specification — SRS](https://docs.google.com/document/d/1YEAAvxMCe4vaFI1bWQHIX41QBMDKrAD_rfF_kSSQkTI/edit) | Draft / FR-01–FR-13 | Sokry with engineers |
| DOC-03 | [System Design Document — SDD](https://docs.google.com/document/d/1Um01HfIaRB1uBNZ8CMVxq1q5etyvnVNSiqVYZJYnXvk/edit) | Draft / Eraser architecture links | Sokry with engineers |
| DOC-04 | [Test plan, OCR metrics, UAT and SUS](https://docs.google.com/document/d/1lhczoZ6zfYaR_2pqgQLF1RkwMFm37nM1FHY1oIpXTAQ/edit) | Draft; no tests/results asserted | All |
| DOC-05 | [User Manual](https://docs.google.com/document/d/1sWgz98netdJtP99nsYlk2F_H2POVPfX8DAb9lP2EDQk/edit) | Draft; screenshots and UI verification pending | Sokry and Kimheang |
| DOC-06 | [Administrator / public OCR API manual](https://docs.google.com/document/d/1a9xA8QCgXESAS5l5Q8MjGBZdOQezZxpuDAuL0s2YrP0/edit) | Draft; API contracts need implementation verification | Kimheang, Sokry |
| DOC-07 | [Submission checklist and weekly logbook](https://docs.google.com/document/d/1PelzTubtRfGqwJMGV7hZaVwQTEnZT-PLRd23LzIA4kk/edit) | Draft / all completions unchecked | Sokry |

## Cross-app source-of-truth
- **GitHub:** approved functional scope, architecture decisions, technical implementation, issues and pull requests. Start [AGENTS.md](../../AGENTS.md) and [Docs index](../README.md).
- **Eraser:** editable candidate architecture, OCR workflow, ERD and sequence diagrams in [diagram registry](../02-architecture/ERASER_DIAGRAMS.md).
- **Google Docs:** student-authored thesis narrative and supporting academic submission drafts in the above register.
- **No automatic synchronization has been configured** between Google Docs, Eraser and GitHub. Agents must read the current documents using their authorized connectors and reconcile any conflicting proposals before edits.

## Submission readiness conditions
1. Obtain approved university FST-01 and supervisor review. The master draft is **not** an official form.
2. Confirm five-versus-six chapters and APA-versus-IEEE reference style with the supervisor before publication.
3. Students must write thesis chapters and supply real references, design choices, dataset provenance, original code and verifiable results, respecting FST AI rules.
4. Capture real screenshots and test results and conduct UAT/SUS as required; do not fabricate values.
5. Export final Google Docs to PDF/DOCX after layout and supervisor review.
6. Validate final Eraser diagram exports as publication-quality figures and provide captions/references.
7. Follow [FST thesis checklist](THESIS_GUIDELINES.md) and [Deliverables](DELIVERABLES.md).

## Agent task flow
At session start, read `AGENTS.md`, GitHub issue and this register, then fetch only relevant live Google Docs/Eraser sources. Do not depend on potentially stale copy in agent memory. At session end, update the issue and PR links with verified evidence. Never silently copy private thesis drafts into a public repository.

## Master thesis Google Docs formatting review (2026-12-01)

**Live document:** https://docs.google.com/document/d/1U3DKvtNhdbq3ZpKXTxvtQv3sqXKWoLtmYOaVy0uUkV8/edit

**Readback verification:** 2026-12-02 (live Google Docs); nine working tabs and the original draft were present. The document is a **structured outline with placeholders**, not completed student-authored thesis chapters.

The original master draft was **preserved** as its own tab. Its existence and formatting were checked; authorship and academic approval were not independently verified. The same document now contains ten native Google Docs tabs: preserved original; cover and front matter; six provisional chapters (Introduction, Literature Review, Research Methodology, System Analysis/Design/Implementation, Testing/Results/Discussion, Conclusion/Recommendations); References; and Appendices/Submission.

**Connector-verified working formatting:** A4 paper size; 1-inch margins; Times New Roman 12 pt body; 1.5 line spacing; justified body paragraphs; centered Heading 1 at 16 pt; Heading 2 at 13 pt; section headings in document outline. These are **interim academic formatting choices, not verified AUB/FST-mandated dimensions**. The preserved source tab was kept as a distinct reference tab; the formatting pass targeted the working tabs.

**Separate supplemental tabbed outline (not the submission master):** https://docs.google.com/document/d/1jpBssAnpMdz0cgqDVJoA6Iy3q1v3oXjuPtRCbPQI3oU/edit — 9 chapter-level tabs and 27 subtabs with outline guidance only. The original linked DOC-00 remains the primary master; do not mistake the supplemental outline for an approved submission or overwrite real thesis text with its placeholders.

### Review and approval checklist — NOT completed
- [ ] Obtain written supervisor decision on **five vs six chapters** and **APA vs IEEE**; adjust headings and references to match the official FST template. Current six chapters are provisional.
- [ ] Confirm exact margin, font, paragraph spacing, cover/logo, title page, signatures and pagination rules from a current approved faculty template.
- [ ] Student team provides verified research literature and properly attributed citations; do not invent sources or outsource full thesis authorship to AI.
- [ ] Confirm dataset permissions, actual Khmer/English CER/WER, field F1, latency, testing evidence, UAT/SUS results and implementation screenshots before drafting factual results/conclusions.
- [ ] Review high-resolution Eraser diagrams from the [18-diagram registry](../02-architecture/ERASER_DIAGRAMS.md); add figure numbers and citations only after student review.
- [ ] Generate a real table of contents, list of figures/tables and final page numbering after chapters are approved; confirm export includes all tabs and avoids unwanted separator pages.
- [ ] Export PDF and DOCX from Google Docs; visually inspect page breaks, figures, headers/footers and citations, and complete the faculty checklist and supervisor review.

**Engineering design remains proposed:** SVG render success of diagrams is not evidence of a working or secure production implementation. This register records document structure/format only. See [Current State](../07-agent/CURRENT_STATE.md) and [Thesis Guidelines](THESIS_GUIDELINES.md).
