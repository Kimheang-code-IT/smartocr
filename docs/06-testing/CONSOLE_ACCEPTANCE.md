# SmartOCR — Console acceptance and evidence checklist

Status: Proposed test plan; no tests executed by this document update.

| Area | Required checks |
|---|---|
| Frontend | Navigation, responsive/keyboard use, Khmer rendering, forms, loading/empty/errors, correction UI |
| API/data | Schema validation, persistence, migrations, job transitions, retry/idempotency, quota reconciliation |
| Integration | Browser/API/DB/R2/worker/inference end-to-end with real authorized samples |
| Security | Cross-account IDs, invalid/revoked keys, role checks, oversized/malformed uploads, rate limits, private downloads, secret scanning |
| OCR | Held-out consented Khmer, English and mixed samples; invoices, receipts, forms, low-quality scans and multi-page PDFs |
| Operations | Health checks, outage recovery, restore and rollback |
| UAT | Follow existing academic plan, 8–10 users and SUS; record actual feedback |

Record dataset provenance/consent, model version, preprocessing, CER/WER, field accuracy, latency and resources. Separate raw and corrected results. Define Khmer segmentation methodology for WER. Set performance targets only after measured baseline.

For every case record FR ID, issue, commit, environment, test command, expected/actual outcome, evidence, owner and reviewer. Status: Proposed/Approved/Implemented/Verified/Blocked. Never infer passing tests from documentation or a mock demo.

Release gate: real secure sign-in, tenant isolation, private upload, real OCR, persisted corrections, correct authorized exports, search, key lifecycle, reconciled usage, negative security tests, staging, restore, reproducible evaluation and student understanding. Optional features require separate scope approval.
