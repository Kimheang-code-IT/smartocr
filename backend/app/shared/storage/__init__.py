"""Private object-storage port, key format and in-memory fake (C02/C03, PROVISIONAL).

Mechanism only: the concrete R2 adapter, credentials and any storage policy are
gated (`B-11`, A02 Q3); `presign_get` and staging keys are deliberately not
modeled (A02 Q12 / Q4 open). See
docs/09-implementation/backend/C02-C03-storage-intake-utilities-2026-12-09.md.
"""
