# Evidence — 2026-12-09 — Database suite, fuzz probes and new mechanisms

**Record:** EV-2026-12-09-03
**Session:** extended autonomous (session 18), start `415368a`
**Type:** executed verification. Database run used a disposable PostgreSQL under the existing B04-R01 guard.

---

## 1. Environment

| Item | Value |
|---|---|
| Date | 2026-12-09 |
| Branch | `feature/49-backend-foundation` |
| Docker | 29.7.2 |
| PostgreSQL image | `postgres:16-alpine` (server 16.x; exact patch not captured) |
| Python | 3.13.5 |
| DB target | `smartocr_review_test` on `127.0.0.1:55433`, container removed afterwards |
| Shared `AGENTS.md` | unchanged (`ebe9e5a3…`) |

---

## 2. Database suite on a disposable PostgreSQL (B04-R01 guard)

**Why the remote opt-in was used:** the guard reads `inet_server_addr()`; inside a Docker container that address is the bridge IP, not loopback. The guard's documented non-loopback path therefore applied: explicit `SMARTOCR_TEST_ALLOW_REMOTE_SERVER=yes` **and** a dedicated `smartocr_test*` role.

Provisioning (all inside the disposable container):

```sql
CREATE ROLE smartocr_test_runner LOGIN PASSWORD '<throwaway>' CREATEDB;
CREATE DATABASE smartocr_review_test OWNER smartocr_test_runner;
ALTER DATABASE smartocr_review_test SET smartocr.test_disposable = 'yes';
ALTER DATABASE smartocr_review_test SET smartocr.test_provisioned_at = '2026-12-09T21:55:00Z';
```

Run:

```powershell
$env:SMARTOCR_TEST_DATABASE_URL='postgresql+psycopg2://smartocr_test_runner:<throwaway>@127.0.0.1:55433/smartocr_review_test'
$env:SMARTOCR_TEST_ALLOW_DESTRUCTIVE='yes'
$env:SMARTOCR_TEST_ALLOW_REMOTE_SERVER='yes'
python -m pytest -m db -q
```

| Observed | Value |
|---|---|
| Result | **32 passed, 151 deselected** |
| Duration | 37.69 s |
| Exit code | 0 |
| Refusals | none (markers and dedicated role accepted) |
| Cleanup | container removed; environment variables removed |

This verifies the provisional migrations, constraint matrix, session/rollback behaviour and migration steps against real PostgreSQL. It does **not** approve the schema (`B-04` still open).

**First attempt (recorded, not hidden):** the same run was refused with `non_loopback_server` because only the loopback-publish flag was set. The guard behaved correctly; the documented remote path was then used. No database was modified by the refused run.

---

## 3. Fuzz and invariant probes (no database)

14,000 generated cases, seed `20261209`:

| Surface | Cases | Result |
|---|---|---|
| `imaging.read_image_size` (random and signature-prefixed bytes) | 5,000 | only `ImageMetadataError`; no crash/hang |
| `keys.parse_object_key` (random strings incl. separators, NUL, spaces) | 5,000 | only `InvalidObjectKey` |
| `read_bounded` (random sizes/limits/chunk sizes) | 2,000 | accepted exact bytes; oversize consumed ≤ `max_bytes + 1` |
| `validate_page_results` (random pages/text/limits) | 2,000 | only typed `ResultValidationError` |
| `normalize_text` determinism (4 forms) | 4 | identical results |

Observed: `fuzz_problems: none`.

---

## 4. New mechanisms verified this session

| Module | Tests | Result |
|---|---|---|
| `app/shared/pagination.py` | 8 | passed |
| `app/shared/storage/integrity.py` | 8 | passed |
| `app/shared/storage/keys.py` scope check | +3 | passed |
| `tests/test_mechanism_integration.py` (integrity + scope) | +2 | passed |

Full no-database suite: **174 passed, 30 skipped** (204 collected).

---

## 5. Limitations

- No R2, HTTP, inference, concurrency or restore drill.
- Database run used a non-loopback (container) server through the guard's opt-in; it is still a disposable local instance, not staging.
- Fuzz probes are bounded and seed-fixed; they are not a proof of correctness.
- `B-04`, `B-05`, `B-06`, `B-09`, `B-11` remain open; nothing here is approved.
