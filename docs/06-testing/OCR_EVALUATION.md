# SmartOCR — OCR Research Evaluation Plan

**Status:** Proposed methodology; **no benchmark values collected or asserted here**
**Owner:** Joint engineering/research; documentation coordinated by Sokry

## Research questions
1. How accurately does the selected OCR model recognize Khmer versus English text across document types?
2. How do results vary by image quality, form type, page complexity and handwriting (if included)?
3. What are latency, failure rate and GPU resource costs?
4. How accurate is structured field extraction after OCR, and how do human corrections improve outcomes?

## Dataset
Build a permissioned and documented sample of Khmer and English invoices, receipts and forms. Separate training/tuning/development from held-out evaluation; prevent duplicate/near-duplicate leakage. Record consent, language, source category, resolutions, number of pages and difficulty. Do not publish customer PII.

## Method
Annotate ground-truth text with consistent Unicode handling, reading-order and normalization rules. Compare against at least a selected baseline system; record model revision, parameters, hardware and timing. Perform identical preprocessing and evaluation policy across alternatives.

## Metrics
- **CER:** `(S + D + I) / N` at character level, with normalization defined.
- **WER:** `(S + D + I) / N` at word/token level, with Khmer segmentation policy documented.
- **Field extraction:** precision, recall and F1 for canonical field/value match.
- **System:** end-to-end and per-page latency distribution, queue time, failed job percentage and GPU/infrastructure cost.
- **Usability:** time to review/correct, UAT and SUS when in scope.

## Results table template
| Model / revision | Dataset subset | CER | WER | Field F1 | P50/P95 latency | Notes |
|---|---|---|---|---|---|---|
| Not evaluated | Khmer invoices | TBD | TBD | TBD | TBD | Pending experimental work |
| Not evaluated | English receipts | TBD | TBD | TBD | TBD | Pending experimental work |

## Integrity & limitations
No invented metrics, unlicensed datasets or claims that dots.mOCR supports Khmer well until experimentally verified. Report selection bias, OCR limitations and variance rather than only best examples.

[OCR pipeline](../02-architecture/OCR_PIPELINE.md) · [Backend issue #53](https://github.com/Kimheang-code-IT/smartocr/issues/53)
