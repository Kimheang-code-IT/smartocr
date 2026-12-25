"""Destructive test-fixture safety guard (B04-R01, remediates ``DEF-B04-01``).

``tests/conftest.py`` executes ``alembic downgrade base`` before and after
every database test, which drops every table in the target database. This
module refuses to let that happen against anything except a disposable,
explicitly authorized, operator-provisioned test database.

Two entry points implement the four layers of the B04-R01 specification:

* :func:`authorize` — layers L1 (explicit ``SMARTOCR_TEST_ALLOW_DESTRUCTIVE``
  opt-in) and L2 (URL parsing, driver allow-list, disposable name pattern,
  protected deny-list). Pure string work: no connection, no I/O, no
  environment reads.
* :func:`verify_identity` — layers L0 (the operator-provisioned database
  marker) and L3 (server-side identity, topology and catalog checks).
  Issues ``SELECT`` statements only, on a single connection.

Safety promises:

* never issues a mutating statement; the identity connection reads only;
* never creates, sets or "repairs" the provisioning marker — its absence
  means the target is not disposable and the run stops;
* never echoes the raw URL or credentials — refusal messages carry the
  masked target and end with ``No operation was performed.``

Failures raise :class:`UnsafeTestDatabaseError`; ``conftest.py`` converts
them to ``pytest.fail(..., pytrace=False)`` so the run exits non-zero
instead of skipping or silently passing.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine, make_url
from sqlalchemy.exc import ArgumentError

# --- Frozen B04-R01 constants (spec §6.1; do not widen or "repair") --------

DISPOSABLE_NAME = re.compile(r"^[a-z0-9_]+_test(?:_[a-z0-9_]+)?$")
PROTECTED_NAMES = frozenset({
    "postgres", "template0", "template1",
    "smartocr", "smartocr_dev", "smartocr_staging", "smartocr_prod", "smartocr_production",
})
ALLOWED_TABLES = frozenset({  # the provisional draft, plus suite-owned helpers
    "accounts", "users", "roles", "role_permissions", "memberships",
    "folders", "documents", "document_pages",
    "ocr_jobs", "ocr_job_attempts", "page_results", "object_deletions",
    # DEC-33: development login, settings and audit trail
    "user_profiles", "user_preferences", "password_credentials", "user_sessions",
    "login_events", "email_changes", "audit_events",
    "extraction_corrections",
    "api_keys", "usage_events", "assistant_threads", "assistant_messages",
    # DEC-35: the contract of the latest main
    "password_resets", "shared_settings",
    "alembic_version", "_b02_probe",
})
PROVISIONING_MARKER = "smartocr.test_disposable"      # database-level setting, value must be "yes"
PROVISIONED_AT_MARKER = "smartocr.test_provisioned_at"
SYSTEM_SCHEMAS = frozenset({"pg_catalog", "information_schema", "pg_toast"})
ALLOWED_EXTENSIONS = frozenset({"plpgsql"})           # default extension; anything else is unexpected
DEDICATED_ROLE_PREFIX = "smartocr_test"                # required only for remote (non-loopback) servers

# --- Implementation constants (not frozen; L2/L3 machinery) -----------------

_ALLOWED_DRIVERS = frozenset({"postgresql", "postgresql+psycopg2", "postgresql+psycopg"})
_LOOPBACK_ADDRESSES = frozenset({"127.0.0.1", "::1"})
_EXPECTED_SCHEMAS = frozenset({"public"})
# Query parameters whose values are credentials: redacted in every masked
# rendering (render_as_string masks url.password only, not query values).
_SENSITIVE_QUERY_KEYS = frozenset({"password", "passfile", "sslpassword", "sslpasswordfile"})
_UNPARSABLE_TARGET = "<unparsable-url>"


@dataclass(frozen=True, slots=True)
class DisposableTarget:
    """The validated target. Immutable; never carries the raw URL or password."""

    database: str
    host: str | None      # None for unix-socket URLs
    port: int | None      # None when the URL omits the port
    driver: str
    masked_url: str       # never contains the password


@dataclass(frozen=True, slots=True)
class ProvisioningMarkers:
    """L0 values read from the database settings (None = not set)."""

    disposable: str | None
    provisioned_at: str | None


@dataclass(frozen=True, slots=True)
class ServerIdentity:
    """L3 server-side identity and topology facts."""

    database: str
    in_recovery: bool
    server_addr: str | None   # None = unix socket
    role: str


@dataclass(frozen=True, slots=True)
class CatalogSnapshot:
    """L3 catalog facts for the schema/object/extension checks."""

    schemas: frozenset[str]
    tables: frozenset[str]      # ordinary/partitioned tables in public
    views: frozenset[str]       # views, materialized views, other relation kinds
    sequences: frozenset[str]
    extensions: frozenset[str]


SettingsReader = Callable[[Connection], ProvisioningMarkers]
IdentityReader = Callable[[Connection], ServerIdentity]
CatalogReader = Callable[[Connection], CatalogSnapshot]


# --- Refusal vocabulary (spec §6.3; every message ends with the final line) --

_REFUSALS: dict[str, tuple[str, str]] = {
    "authorization_missing": (
        "SMARTOCR_TEST_DATABASE_URL is set but destructive authorization is missing.",
        "A test run executes 'alembic downgrade base' before and after every database\n"
        "test, which drops every table in the target database.\n"
        "Set SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes ONLY for a disposable database that\n"
        "you created for this run and will delete afterwards. No operation was performed.",
    ),
    "unparsable_url": (
        "SMARTOCR_TEST_DATABASE_URL could not be parsed as a SQLAlchemy URL.",
        "The guard refuses to act on a target it cannot parse.\n"
        "No operation was performed.",
    ),
    "non_postgresql_url": (
        "Only PostgreSQL URLs using the psycopg2 or psycopg driver are accepted for database tests.",
        "Other dialects (including postgresql+asyncpg and SQLite) are refused at the test boundary.\n"
        "No operation was performed.",
    ),
    "database_name_not_disposable": (
        "The target database name does not follow the disposable test-database pattern.",
        "Expected a name matching ^[a-z0-9_]+_test(?:_[a-z0-9_]+)?$ (for example smartocr_r01_test).\n"
        "No operation was performed.",
    ),
    "database_name_protected": (
        "The target database name is on the protected deny-list.",
        "This name can never be used for destructive test runs, whatever pattern-like suffix it has.\n"
        "No operation was performed.",
    ),
    "provisioning_marker_missing": (
        "The target database does not carry the provisioning marker smartocr.test_disposable.",
        "The marker is set by the operator at provisioning time (ALTER DATABASE ... SET\n"
        "smartocr.test_disposable = 'yes'); the suite never creates, sets or repairs it.\n"
        "A missing marker means the database was not provisioned for this run.\n"
        "No operation was performed.",
    ),
    "provisioning_marker_invalid": (
        "The provisioning marker smartocr.test_disposable is set but its value is not 'yes'.",
        "Only the exact value 'yes' marks a database as disposable.\n"
        "No operation was performed.",
    ),
    "database_redirect_detected": (
        "The server reports a different database than the URL names.",
        "current_database() did not match the URL's database; the connection may point\n"
        "through a pooler or redirect. No operation was performed.",
    ),
    "standby_database": (
        "The server reports that it is in recovery (standby or replica).",
        "pg_is_in_recovery() returned true; a standby can never be a destructive target.\n"
        "No operation was performed.",
    ),
    "non_loopback_server": (
        "The server listener is not loopback.",
        "Database tests require a loopback-bound (or unix-socket) disposable instance.\n"
        "A non-loopback server additionally requires SMARTOCR_TEST_ALLOW_REMOTE_SERVER=yes.\n"
        "No operation was performed.",
    ),
    "test_role_not_dedicated": (
        "A non-loopback server additionally requires a dedicated test role.",
        "The connection role must begin with smartocr_test; shared or superuser roles\n"
        "are refused on remote targets. No operation was performed.",
    ),
    "unknown_schemas_present": (
        "The target database contains schemas outside the system set.",
        "A disposable test database must contain only the public schema (plus system schemas).\n"
        "No operation was performed.",
    ),
    "unknown_tables_present": (
        "The public schema contains tables outside the expected disposable set.",
        "A shared or misnamed database would contain such tables; the run stops.\n"
        "No operation was performed.",
    ),
    "unexpected_objects_present": (
        "The public schema contains views, materialized views or sequences.",
        "These are not created by the test suite and indicate a non-disposable target.\n"
        "No operation was performed.",
    ),
    "unexpected_extensions_present": (
        "The target database has extensions beyond the default plpgsql.",
        "Extensions indicate a shared or production-like database.\n"
        "No operation was performed.",
    ),
}


class UnsafeTestDatabaseError(RuntimeError):
    """Raised when a target fails any guard layer.

    Attributes ``reason`` (stable refusal code from the §6.4 vocabulary) and
    ``masked_target`` (never contains credentials). ``str()`` yields the full
    §6.3-style message, which always ends with ``No operation was performed.``
    """

    def __init__(self, reason: str, masked_target: str, *, detail: str | None = None) -> None:
        self.reason = reason
        self.masked_target = masked_target
        headline, explanation = _REFUSALS[reason]
        lines = [headline, f"Refusal reason: {reason}", f"Target: {masked_target}"]
        if detail:
            lines.append(detail)
        lines.append(explanation)
        super().__init__("\n".join(lines))


# --- Helpers ----------------------------------------------------------------


def _is_yes(flag: str | None) -> bool:
    return flag is not None and flag.strip().lower() == "yes"


def _masked_url(url) -> str:
    """Masked rendering: password → ``***`` and sensitive query values → ``***``.

    Never interpolates the raw string. SQLAlchemy's ``render_as_string`` masks
    ``url.password`` only, so query credentials are redacted explicitly first.
    """
    query = {
        key: ("***" if key in _SENSITIVE_QUERY_KEYS else value)
        for key, value in url.query.items()
    }
    return url.set(query=query).render_as_string(hide_password=True)


def _best_effort_masked(raw_url: str) -> str:
    """Mask a URL for a refusal raised before the URL could be validated."""
    try:
        return _masked_url(make_url(raw_url))
    except ArgumentError:
        return _UNPARSABLE_TARGET


def _name_list(caption: str, names: Iterable[str]) -> str:
    return f"{caption}: {', '.join(sorted(names))}"


# --- authorize(): layers L1 + L2 (pure) --------------------------------------


def authorize(raw_url: str, allow_flag: str | None) -> DisposableTarget:
    """Validate the explicit opt-in (L1) and the URL/name rules (L2).

    Pure: no connection, no I/O, no environment reads. Refusal order:
    ``authorization_missing`` → ``unparsable_url`` → ``non_postgresql_url``
    → ``database_name_protected`` (deny-list wins over the pattern) →
    ``database_name_not_disposable``.

    Raises:
        UnsafeTestDatabaseError: with the matching reason code and the masked
            target; the message never echoes the raw URL or the password.
    """
    if not _is_yes(allow_flag):
        raise UnsafeTestDatabaseError(
            "authorization_missing", _best_effort_masked(raw_url)
        )

    try:
        url = make_url(raw_url)
    except ArgumentError as exc:
        raise UnsafeTestDatabaseError("unparsable_url", _UNPARSABLE_TARGET) from exc

    if url.drivername not in _ALLOWED_DRIVERS:
        raise UnsafeTestDatabaseError(
            "non_postgresql_url", _masked_url(url), detail=f"Driver: {url.drivername}"
        )

    database = url.database
    if database is not None and database in PROTECTED_NAMES:
        raise UnsafeTestDatabaseError("database_name_protected", _masked_url(url))
    if not database or DISPOSABLE_NAME.match(database) is None:
        raise UnsafeTestDatabaseError("database_name_not_disposable", _masked_url(url))

    return DisposableTarget(
        database=database,
        host=url.host,
        port=url.port,
        driver=url.drivername,
        masked_url=_masked_url(url),
    )


# --- Default readers for verify_identity() (SELECT statements only) ----------


def _read_settings(connection: Connection) -> ProvisioningMarkers:
    row = connection.execute(
        text(
            "SELECT current_setting(:marker, true) AS disposable_value, "
            "current_setting(:marker_at, true) AS provisioned_at_value"
        ),
        {"marker": PROVISIONING_MARKER, "marker_at": PROVISIONED_AT_MARKER},
    ).one()
    return ProvisioningMarkers(
        disposable=row.disposable_value, provisioned_at=row.provisioned_at_value
    )


def _read_identity(connection: Connection) -> ServerIdentity:
    row = connection.execute(
        text(
            "SELECT current_database() AS database_name, "
            "pg_is_in_recovery() AS in_recovery, "
            "host(inet_server_addr()) AS server_addr, "
            "current_user AS role_name"
        )
    ).one()
    return ServerIdentity(
        database=row.database_name,
        in_recovery=bool(row.in_recovery),
        server_addr=row.server_addr,
        role=row.role_name,
    )


def _read_catalog(connection: Connection) -> CatalogSnapshot:
    schemas = frozenset(
        row[0] for row in connection.execute(text("SELECT nspname FROM pg_catalog.pg_namespace"))
    )
    tables: set[str] = set()
    views: set[str] = set()
    sequences: set[str] = set()
    objects = connection.execute(
        text(
            "SELECT n.nspname AS schema_name, c.relname AS object_name, c.relkind "
            "FROM pg_catalog.pg_class c "
            "JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname NOT LIKE 'pg\\_%' "
            "AND n.nspname <> 'information_schema'"
        )
    )
    for schema_name, object_name, relkind in objects:
        if schema_name != "public":
            continue  # non-public schemas are caught by the schema check
        if relkind in ("r", "p"):
            tables.add(object_name)
        elif relkind in ("v", "m"):
            views.add(object_name)
        elif relkind == "S":
            sequences.add(object_name)
        elif relkind in ("i", "I"):
            # Indexes are the expected infrastructure of every PK/UNIQUE/INDEX
            # definition; the spec's L3 vocabulary is views/matviews/sequences.
            continue
        else:
            views.add(object_name)  # any other relation kind is an unexpected object
    extensions = frozenset(
        row[0] for row in connection.execute(text("SELECT extname FROM pg_catalog.pg_extension"))
    )
    return CatalogSnapshot(
        schemas=schemas,
        tables=frozenset(tables),
        views=frozenset(views),
        sequences=frozenset(sequences),
        extensions=extensions,
    )


# --- verify_identity(): layers L0 + L3 (read-only, one connection) ----------


def verify_identity(
    engine: Engine,
    target: DisposableTarget,
    *,
    allow_remote: bool = False,
    settings: SettingsReader = _read_settings,
    identity: IdentityReader = _read_identity,
    catalog: CatalogReader = _read_catalog,
) -> None:
    """Verify the provisioning marker (L0) and the server-side identity and
    topology (L3) against ``target``.

    Opens exactly one connection and issues ``SELECT`` statements only; the
    engine's lifecycle belongs to the caller. Readers are injectable so every
    refusal path is unit-testable without a database.

    Refusal order: ``provisioning_marker_missing`` →
    ``provisioning_marker_invalid`` → ``database_redirect_detected`` →
    ``standby_database`` → ``non_loopback_server`` (unless ``allow_remote``)
    → ``test_role_not_dedicated`` (remote targets only) →
    ``unknown_schemas_present`` → ``unknown_tables_present`` →
    ``unexpected_objects_present`` → ``unexpected_extensions_present``.

    Raises:
        UnsafeTestDatabaseError: with the matching reason code. Nothing is
            created, dropped or truncated; the connection issued ``SELECT``s
            only.
    """
    with engine.connect() as connection:
        markers = settings(connection)
        if markers.disposable is None:
            raise UnsafeTestDatabaseError("provisioning_marker_missing", target.masked_url)
        if markers.disposable != "yes":
            raise UnsafeTestDatabaseError(
                "provisioning_marker_invalid",
                target.masked_url,
                detail=f"Marker value: {markers.disposable!r}",
            )

        server = identity(connection)
        if server.database != target.database:
            raise UnsafeTestDatabaseError(
                "database_redirect_detected",
                target.masked_url,
                detail=f"current_database(): {server.database}",
            )
        if server.in_recovery:
            raise UnsafeTestDatabaseError("standby_database", target.masked_url)
        if server.server_addr is not None and server.server_addr not in _LOOPBACK_ADDRESSES:
            if not allow_remote:
                raise UnsafeTestDatabaseError(
                    "non_loopback_server",
                    target.masked_url,
                    detail=f"Server address: {server.server_addr}",
                )
            if not server.role.startswith(DEDICATED_ROLE_PREFIX):
                raise UnsafeTestDatabaseError(
                    "test_role_not_dedicated",
                    target.masked_url,
                    detail=f"Role: {server.role}",
                )

        snapshot = catalog(connection)
        unexpected_schemas = snapshot.schemas - SYSTEM_SCHEMAS - _EXPECTED_SCHEMAS
        if unexpected_schemas:
            raise UnsafeTestDatabaseError(
                "unknown_schemas_present",
                target.masked_url,
                detail=_name_list("Unexpected schemas", unexpected_schemas),
            )
        unexpected_tables = snapshot.tables - ALLOWED_TABLES
        if unexpected_tables:
            raise UnsafeTestDatabaseError(
                "unknown_tables_present",
                target.masked_url,
                detail=_name_list("Unexpected tables", unexpected_tables),
            )
        if snapshot.views or snapshot.sequences:
            raise UnsafeTestDatabaseError(
                "unexpected_objects_present",
                target.masked_url,
                detail=_name_list(
                    "Unexpected objects", snapshot.views | snapshot.sequences
                ),
            )
        unexpected_extensions = snapshot.extensions - ALLOWED_EXTENSIONS
        if unexpected_extensions:
            raise UnsafeTestDatabaseError(
                "unexpected_extensions_present",
                target.masked_url,
                detail=_name_list("Unexpected extensions", unexpected_extensions),
            )
