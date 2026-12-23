# Evidence: 2026-12-14, macOS runtime setup and re-run of both suites

**Record:** EV-2026-12-14-01
**Session:** second session of 2026-12-14. The owner authorized installing Python 3.11 and PostgreSQL 16 ("yes, install Python 3.11 and PostgreSQL 16"), which resolves `B-13`
**Type:** environment setup plus executed verification of the **existing** suites. No source, test, schema or migration file was changed.
**AI assistance:** Claude Code (Claude Opus 5.5) installed the tools, ran the commands and wrote this record.

---

## 1. Environment

| Item | Value |
|---|---|
| Date | 2026-12-14 |
| Host | macOS 15.1 (24B2082), Apple Silicon (`arm64`) |
| Branch / HEAD | `feature/49-backend-foundation` at `ddd60e3`. The code under test is unchanged since `27843b1`; the working tree differs only in uncommitted docs (`B-14`) |
| Python | **3.11.18**, a uv-managed CPython (`cpython-3.11.18-macos-aarch64-none`) |
| uv | 0.13.15. Release tarball `uv-aarch64-apple-darwin.tar.gz`, SHA-256 `fd5de59c…8a6c21`, checked against the published `.sha256` (OK). Installed to `~/.local/bin` (not on `PATH`; shell profile not modified) |
| Virtualenv | `backend/.venv` (already git-ignored by `.venv/`). Installed with `uv pip install -r pyproject.toml --extra dev` |
| Resolved packages | fastapi 0.128.8, pydantic 2.14.4, pydantic-settings 2.16.4, SQLAlchemy 2.0.59, alembic 1.20.1, psycopg2-binary 2.9.13, pytest 9.2.0. All are within the proposed `pyproject.toml` ranges (`B-06` still open) |
| PostgreSQL | **16.13**. zonky `embedded-postgres-binaries-darwin-arm64v8:16.13.0` from Maven Central, SHA-1 `49529876…f8f511`, checked against the published `.sha1` (match). Extracted to `~/.local/pgsql16` (`initdb`, `pg_ctl`, `postgres`; no `psql`). Universal binary (x86_64 + arm64); `version()` reports `x86_64-apple-darwin24.6.0` as the build host |
| Why 16.13 | Matches the version of the 2026-12-07/08 recorded runs, so results are directly comparable. Newer patches (up to 16.16) exist; this is a disposable loopback test server only |
| No system changes | No `sudo`, no Homebrew, no launchd service, no shell-profile edit |

## 2. Unit suite, no database configured

```sh
cd backend
env -u SMARTOCR_TEST_DATABASE_URL -u SMARTOCR_TEST_ALLOW_DESTRUCTIVE \
  .venv/bin/python -m pytest -q -p no:cacheprovider
```

**Result: 174 passed, 30 skipped** in 0.13 s. Every skip carries the reason "SMARTOCR_TEST_DATABASE_URL is not set … This is a skip, not a pass." This equals the last recorded no-database count (2026-12-09, Windows, Python 3.13.5).

## 3. Disposable PostgreSQL cluster

Created in the agent's temporary scratch directory, then removed (section 5):

```sh
initdb -D <scratch>/pg16-cluster -U postgres --auth=trust --encoding=UTF8 --locale=C
pg_ctl -D <scratch>/pg16-cluster -o "-p 55432 -c listen_addresses=127.0.0.1 -c unix_socket_directories=<scratch>/pgsock" -w start
```

Operator marker (via psycopg2, because the bundle has no `psql`):

```sql
CREATE DATABASE smartocr_macos_test;
ALTER DATABASE smartocr_macos_test SET smartocr.test_disposable = 'yes';
ALTER DATABASE smartocr_macos_test SET smartocr.test_provisioned_at = '<UTC ISO-8601 at creation>';
```

Loopback listener with trust auth means no password exists and the guard's remote opt-in was **not** used (unlike the Docker run on 2026-12-09).

## 4. Runs against the disposable database

```sh
SMARTOCR_TEST_DATABASE_URL='postgresql+psycopg2://postgres@127.0.0.1:55432/smartocr_macos_test' \
SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes .venv/bin/python -m pytest -q -p no:cacheprovider
```

| Run | Result | Exit |
|---|---|---|
| Full suite | **204 passed, 0 skipped** in 1.86 s | 0 |
| `-m db` | **32 passed**, 172 deselected | not captured (output piped to `tail`) |
| `-m "not db"` (no env vars) | **172 passed**, 32 deselected | not captured (output piped to `tail`) |
| Negative check: URL set, `SMARTOCR_TEST_ALLOW_DESTRUCTIVE` **unset**, `-m db -x` | Setup **ERROR** with `Refusal reason: authorization_missing`. The guard fails closed, as specified | not captured (output piped to `grep`); the error was observed |

Count reconciliation: 32 `db` + 172 unit = 204. The no-database run shows 174 + 30 because 2 of the 32 `db`-marked items are evaluated without a connection. **Not investigated further.** This matches the 2026-12-09 counts (32 marked DB tests passed; 174 + 30 without a database).

## 5. Cleanup

`pg_ctl stop -m fast`, then the cluster directory and socket directory were deleted. `pgrep` showed no remaining `postgres` process. The installed binaries (`~/.local/pgsql16`), uv and Python 3.11 stay for future runs. Raw console outputs were kept only in the session scratch directory; the results above are transcribed from them.

## 6. Limitations

- One machine, one run, local only. **Still no CI** and no persistent project database (`B-08` unchanged).
- This re-confirms the **existing** tests on a new platform. It does not verify anything those tests don't cover, and it approves no design (`B-04`/`B-05`/`B-06`/`B-09` unchanged).
- The PostgreSQL build comes from a third-party packager (zonky), not the PostgreSQL project or EDB. Checksums were verified against the Maven Central metadata, but no signature was checked.
- Python 3.11.18 is the floor version of the proposed range. Earlier evidence used 3.13.5, so both ends of the range have now passed once each.
