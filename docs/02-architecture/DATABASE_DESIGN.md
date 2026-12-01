# SmartOCR — Database Design

**Status:** Proposed schema inventory; final ERD/migrations not yet verified
**Owner:** Un Vongvechika
**Review:** Moeng Kimheang (API/security), Seab Sokry (SDD)

## Candidate PostgreSQL entities
| Entity | Purpose | Key relationships |
|---|---|---|
| users | App identity mapped to OIDC subject | account memberships |
| accounts | Tenant/account boundary | users, documents, API keys |
| memberships / roles | Authorization mapping | users → accounts |
| documents | Private file metadata, status and owner | account, R2 object |
| document_pages | Per-page metadata and ordering | document |
| ocr_jobs | Queue lifecycle, retry state, model version | document, account |
| ocr_results | Text, confidence metadata, timing | job/page |
| extracted_fields | Structured form/invoice values | result/document |
| corrections | Human changes and audit trail | result, actor |
| api_keys | Hashed credential material, scopes and revocation | account |
| api_usage | Authorized request quota/accounting history | account/key |
| audit_events | Security-relevant actions with safe metadata | actor/account |

These names are **design candidates**, not confirmed database tables.

## Design and data integrity
- Use normalized schema (target 3NF), FKs, unique constraints, explicit nullable rules, UTC timestamps plus business locale handling.
- Index account-scoped access, document ownership, job status and date filters; verify query plans with representative test data.
- Preserve transactional consistency across job creation/status, document removal and extraction corrections.
- Prefer Alembic migrations with rollback notes; never rewrite migrations already deployed without review.
- R2 object keys/versions are stored in DB; actual document bytes remain in private object storage. Never store R2 secrets in rows.
- Use separate retention/deletion policies for documents, text, thumbnails and audit metadata.

## Security boundary
Never rely on API filter alone; repository/service queries must enforce account/document ownership. Verify no cross-account record retrieval, export or modification is possible.

## Required design evidence
Conceptual, logical and physical ERD; field/data dictionary; constraints; DB migration history; example queries and test results; normalization rationale; backup and restore evidence.

[System architecture](SYSTEM_ARCHITECTURE.md) · [Backend workstreams #50](https://github.com/Kimheang-code-IT/smartocr/issues/50) · [Test plan](../06-testing/TEST_STRATEGY.md)
