# SmartOCR — Backup, Restore and Data Retention

**Status:** Proposed runbook; no restoration drill verified
**Owner:** Moeng Kimheang (scheduler/storage) + Un Vongvechika (database integrity)

## Scope
PostgreSQL schema/data; R2 document objects; configuration metadata needed for recovery; audit/usage records as permitted by consent and privacy policy. Secrets must be stored separately and never included in ordinary backup archives.

## Proposed process
1. Define approval for backup frequency, retention, RPO/RTO and legal/user deletion expectations.
2. Take consistent PostgreSQL logical or physical backup with timestamp, version, checksum and encryption.
3. Protect off-host backup copies using limited credentials, verified access and retention rules.
4. Plan R2 object versioning/replication or explicit object backup if required; a DB dump alone does not restore files.
5. Encrypt and test isolated restore; verify tables/FKs, sample OCR results and document-file references.
6. Record backup failures and restore test results; alert on missed schedules and storage capacity.

## Recovery drill checklist
- [ ] Confirm restore approval and isolate staging restore target.
- [ ] Verify backup integrity and expected DB version.
- [ ] Restore DB without damaging production.
- [ ] Restore necessary private documents or verify remote object availability.
- [ ] Reconcile document ↔ R2 links and job states.
- [ ] Run authorization, migration and OCR smoke tests.
- [ ] Record elapsed recovery time, issues and findings.

## Security/academic evidence
Keep only sanitized logs and screenshots in GitHub. Real customer files, secret keys, user details and raw backups must not be committed.

[Deployment](DEPLOYMENT.md) · [Database](../02-architecture/DATABASE_DESIGN.md)
