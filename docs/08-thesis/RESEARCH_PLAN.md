# SmartOCR — Research Plan

**Status:** Student research planning template; research conclusions not written or verified
**Owner:** Seab Sokry, with all three students responsible for analysis

## Proposed problem statement to investigate
Document processing from Khmer/English invoices, receipts and forms may be time-consuming and inaccurate with manual processes. The team must document real stakeholder evidence, constraints and baseline systems; this statement is a starting hypothesis, not an observed result.

## Research objectives
1. Investigate existing OCR/document management solutions and compare at least three.
2. Build an ethically collected/consented Khmer and English document evaluation dataset.
3. Measure CER/WER, key-field accuracy/F1, latency and reliability for candidate models.
4. Develop and evaluate student-owned SmartOCR workflows, security and usability.
5. Conduct acceptance/usability research with approximately 8–10 users per FST guidance.

## Proposed methodology
- Literature review: OCR, multilingual document processing, information extraction, human-in-the-loop review and responsible data handling.
- Comparative analysis: choose and document baseline solutions, features, weaknesses, licensing and evidence.
- Study design: define language proportions, document classes, stratification, ground truth, evaluation metrics and privacy/consent.
- Implementation: student-authored engineering supported by design and test evidence.
- Evaluation: OCR/field metrics, API/server reliability, UAT and SUS with reproducible procedures.
- Analysis: limitations, threats to validity, sample bias and practical implications.

## Research ethics and provenance
Never place identifiable customer documents, student identifiers or secrets in the Git repository. Store sample provenance, consent and annotation guidance in approved protected locations. Record when a baseline or model cannot process Khmer.

## Evidence register template
| Research question | Dataset/reference | Procedure | Result | Limitations | Evidence link |
|---|---|---|---|---|---|
| Khmer OCR accuracy | Not collected | Defined in evaluation plan | TBD | TBD | TBD |

## Academic integrity
Students must write the actual narrative, interpret results and validate references. Use AI only in ways allowed by the FST policy; do not request a fully generated thesis.

[OCR evaluation](../06-testing/OCR_EVALUATION.md) · [Thesis guidelines](THESIS_GUIDELINES.md)
