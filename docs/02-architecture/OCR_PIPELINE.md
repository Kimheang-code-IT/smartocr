# SmartOCR — OCR Processing Pipeline

**Status:** Design proposal; model capability and GPU reliability require experimental validation
**Owner:** Moeng Kimheang (model/inference); Un Vongvechika (worker/persistence)

```mermaid
flowchart LR
  Upload[Validated upload] --> R2[Private object storage]
  R2 --> Queue[Queued OCR job]
  Queue --> Pre[Safe PDF/page processing]
  Pre --> Model[dots.mOCR via vLLM on Vast.ai]
  Model --> Parse[Normalize and validate output]
  Parse --> Save[Store per-page results]
  Save --> Review[User preview and correction]
  Queue --> Fail[Bounded retry / failure handling]
```

## Job states
Proposed: `pending`, `queued`, `processing`, `completed`, `failed` (with retry count, safe error code and timestamps). Transitions must be atomic and idempotent; expired/stuck jobs must be recoverable.

## Input processing
Validate actual file content, permitted types and size; constrain number and resolution of PDF pages; reject malicious or decompression-bomb inputs. Securely fetch only the authorized R2 object. For PDF, maintain original page order and preserve provenance.

## Inference
Pin/test the model revision and tokenizer; confirm vLLM supports the chosen model deployment path and image/multipage handling. Encrypt inference traffic; restrict GPU endpoint, enforce timeouts, avoid exposing customer documents in logs. If inference is unavailable, retry within budget and return an actionable status.

## Output
Store original extracted text per page, model revision, extraction timestamp, correction versions, Unicode normalization policy and optional field schemas. Keep model raw output for reproducibility only if privacy and retention policy permit it.

## Evaluation
Define consented held-out Khmer/English samples and baseline OCR systems, compute CER/WER consistently, inspect Khmer grapheme/Unicode segmentation effects, report field precision/recall/F1 and end-to-end latency/cost. **No predefined accuracy claim is supported yet.**

## Acceptance
Valid/invalid inputs, account isolation, PDF page order, retries, duplicate submission, GPU outage, malformed output and editable corrections have recorded tests.

[Architecture](SYSTEM_ARCHITECTURE.md) · [Evaluation](../06-testing/OCR_EVALUATION.md) · [Workstream #53](https://github.com/Kimheang-code-IT/smartocr/issues/53)
