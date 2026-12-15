"""Unit tests for the B04-R01 destructive-fixture guard (T-B04-26a…r).

All cases run WITHOUT a database: the environment is set with ``monkeypatch``
and the L0/L3 readers are injected as fakes. The integration case T-B04-26j
runs on the operator-provisioned disposable cluster and is recorded in the
B04-R01 evidence file, not as a permanent test.
"""

from __future__ import annotations

import dataclasses

import pytest

import conftest
import db_guard

# --- Shared helpers ----------------------------------------------------------


def _refusal_of(url: str, flag: str | None) -> db_guard.UnsafeTestDatabaseError:
    with pytest.raises(db_guard.UnsafeTestDatabaseError) as excinfo:
        db_guard.authorize(url, flag)
    return excinfo.value


class _FakeConnection:
    def __enter__(self) -> "_FakeConnection":
        return self

    def __exit__(self, *args: object) -> bool:
        return False


class _FakeEngine:
    def connect(self) -> _FakeConnection:
        return _FakeConnection()


_TARGET = db_guard.DisposableTarget(
    database="smartocr_b03_test",
    host="localhost",
    port=5434,
    driver="postgresql+psycopg2",
    masked_url="postgresql+psycopg2://***@localhost:5434/smartocr_b03_test",
)


def _settings_reader(
    disposable: str | None = "yes", provisioned_at: str | None = "2026-12-08T00:00:00Z"
):
    def reader(connection: object) -> db_guard.ProvisioningMarkers:
        return db_guard.ProvisioningMarkers(disposable=disposable, provisioned_at=provisioned_at)

    return reader


def _identity_reader(
    database: str = "smartocr_b03_test",
    in_recovery: bool = False,
    server_addr: str | None = "127.0.0.1",
    role: str = "postgres",
):
    def reader(connection: object) -> db_guard.ServerIdentity:
        return db_guard.ServerIdentity(
            database=database, in_recovery=in_recovery, server_addr=server_addr, role=role
        )

    return reader


def _catalog_reader(
    schemas: frozenset[str] = frozenset({"pg_catalog", "information_schema", "pg_toast", "public"}),
    tables: frozenset[str] = frozenset({"accounts", "alembic_version"}),
    views: frozenset[str] = frozenset(),
    sequences: frozenset[str] = frozenset(),
    extensions: frozenset[str] = frozenset({"plpgsql"}),
):
    def reader(connection: object) -> db_guard.CatalogSnapshot:
        return db_guard.CatalogSnapshot(
            schemas=frozenset(schemas),
            tables=frozenset(tables),
            views=frozenset(views),
            sequences=frozenset(sequences),
            extensions=frozenset(extensions),
        )

    return reader


def _verify(**overrides: object) -> None:
    kwargs: dict[str, object] = {
        "settings": _settings_reader(),
        "identity": _identity_reader(),
        "catalog": _catalog_reader(),
    }
    kwargs.update(overrides)
    db_guard.verify_identity(_FakeEngine(), _TARGET, **kwargs)


def _verify_refusal(**overrides: object) -> db_guard.UnsafeTestDatabaseError:
    with pytest.raises(db_guard.UnsafeTestDatabaseError) as excinfo:
        _verify(**overrides)
    return excinfo.value


# --- T-B04-26a: explicit authorization (L1) -----------------------------------


def test_tb04_26a_flag_absent_refused() -> None:
    error = _refusal_of("postgresql+psycopg2://localhost:5434/smartocr_b03_test", None)
    assert error.reason == "authorization_missing"
    assert str(error).endswith("No operation was performed.")
    # A credential-less URL has no password to mask: the masked form equals
    # the URL with any sensitive values redacted (here: nothing to redact).
    assert "Target: postgresql+psycopg2://localhost:5434/smartocr_b03_test" in str(error)


def test_tb04_26a_flag_no_is_not_authorization() -> None:
    # A truthy-but-wrong value must not pass: only the exact "yes" counts.
    for wrong_flag in ("no", "false", "0", "YES ", "true"):
        if wrong_flag.strip().lower() == "yes":
            continue
        error = _refusal_of("postgresql+psycopg2://localhost:5434/smartocr_b03_test", wrong_flag)
        assert error.reason == "authorization_missing"


def test_tb04_26a_flag_yes_accepted_case_insensitive() -> None:
    target = db_guard.authorize(
        "postgresql+psycopg2://localhost:5434/smartocr_b03_test", "  YES "
    )
    assert target.database == "smartocr_b03_test"


def test_tb04_26a_wired_conftest_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "SMARTOCR_TEST_DATABASE_URL", "postgresql+psycopg2://localhost:5434/smartocr_wired_test"
    )
    monkeypatch.delenv("SMARTOCR_TEST_ALLOW_DESTRUCTIVE", raising=False)
    with pytest.raises(pytest.fail.Exception) as excinfo:
        conftest._resolve_database_url()
    assert "authorization_missing" in str(excinfo.value)
    assert str(excinfo.value).endswith("No operation was performed.")


# --- L2: URL parsing, drivers, naming ------------------------------------------


def test_tb04_26_unparsable_url_refused() -> None:
    error = _refusal_of("this is not a url", "yes")
    assert error.reason == "unparsable_url"
    assert "this is not a url" not in str(error)
    assert "<unparsable-url>" in str(error)


def test_tb04_26_order_l1_before_l2() -> None:
    # Flag missing AND unparsable URL: the authorization refusal wins.
    error = _refusal_of("this is not a url", None)
    assert error.reason == "authorization_missing"


def test_tb04_26d_sqlite_refused() -> None:
    assert _refusal_of("sqlite:///x", "yes").reason == "non_postgresql_url"


def test_tb04_26d_asyncpg_refused() -> None:
    error = _refusal_of("postgresql+asyncpg://localhost/some_test", "yes")
    assert error.reason == "non_postgresql_url"


def test_tb04_26b_protected_name_refused() -> None:
    # "smartocr" also fails the pattern; the deny-list must win.
    error = _refusal_of("postgresql+psycopg2://localhost:5432/smartocr", "yes")
    assert error.reason == "database_name_protected"
    for protected in ("postgres", "template0", "template1", "smartocr_staging", "smartocr_prod"):
        reason = _refusal_of(f"postgresql+psycopg2://localhost:5432/{protected}", "yes").reason
        assert reason == "database_name_protected", protected


def test_tb04_26c_not_disposable_refused() -> None:
    assert _refusal_of("postgresql+psycopg2://localhost:5432/mydatabase", "yes").reason == (
        "database_name_not_disposable"
    )


def test_tb04_26c_missing_database_refused() -> None:
    # URL without a database name: None must not crash the regex check.
    error = _refusal_of("postgresql+psycopg2://localhost", "yes")
    assert error.reason == "database_name_not_disposable"


def test_tb04_26c_uppercase_name_refused() -> None:
    error = _refusal_of("postgresql+psycopg2://localhost:5432/Smartocr_B03_Test", "yes")
    assert error.reason == "database_name_not_disposable"


# --- T-B04-26e: credential redaction -------------------------------------------


def test_tb04_26e_password_redacted_in_target() -> None:
    target = db_guard.authorize(
        "postgresql+psycopg2://operator:s3cret@localhost:5434/smartocr_b03_test", "yes"
    )
    assert "s3cret" not in target.masked_url
    assert ":***@" in target.masked_url


def test_tb04_26e_password_absent_from_refusal_messages() -> None:
    error = _refusal_of(
        "postgresql+psycopg2://operator:s3cret@localhost:5432/smartocr", "yes"
    )
    assert "s3cret" not in str(error)
    assert ":***@" in str(error)


def test_query_param_password_redacted() -> None:
    target = db_guard.authorize(
        "postgresql+psycopg2://operator:s3cret@localhost:5434/smartocr_b03_test?password=qpass", "yes"
    )
    assert "s3cret" not in target.masked_url
    assert "qpass" not in target.masked_url
    assert "***" in target.masked_url


# --- Immutability and message vocabulary ---------------------------------------


def test_target_is_immutable() -> None:
    with pytest.raises(dataclasses.FrozenInstanceError):
        _TARGET.database = "postgres"  # type: ignore[misc]
    # Unknown attributes are also refused: Python 3.13's frozen+slots
    # generated __setattr__ raises TypeError for them (AttributeError is the
    # non-slots behaviour); both mean the assignment did not happen.
    with pytest.raises((AttributeError, TypeError)):
        _TARGET.extra = "forbidden"  # type: ignore[attr-defined]


def test_refusal_vocabulary_is_complete_and_stable() -> None:
    expected = {
        "authorization_missing", "unparsable_url", "non_postgresql_url",
        "database_name_not_disposable", "database_name_protected",
        "provisioning_marker_missing", "provisioning_marker_invalid",
        "database_redirect_detected", "standby_database", "non_loopback_server",
        "test_role_not_dedicated", "unknown_schemas_present", "unknown_tables_present",
        "unexpected_objects_present", "unexpected_extensions_present",
    }
    assert set(db_guard._REFUSALS) == expected
    for reason in expected:
        error = db_guard.UnsafeTestDatabaseError(reason, "masked-target")
        assert error.reason == reason
        assert str(error).endswith("No operation was performed.")
        assert "Target: masked-target" in str(error)


# --- L0: provisioning marker ----------------------------------------------------


def test_tb04_26k_marker_missing_refused() -> None:
    error = _verify_refusal(settings=_settings_reader(disposable=None))
    assert error.reason == "provisioning_marker_missing"


def test_tb04_26l_marker_invalid_refused() -> None:
    error = _verify_refusal(settings=_settings_reader(disposable="no"))
    assert error.reason == "provisioning_marker_invalid"


# --- L3: identity, topology, catalog ----------------------------------------------


def test_tb04_26g_redirect_detected() -> None:
    error = _verify_refusal(identity=_identity_reader(database="some_other_db"))
    assert error.reason == "database_redirect_detected"


def test_tb04_26h_standby_refused() -> None:
    error = _verify_refusal(identity=_identity_reader(in_recovery=True))
    assert error.reason == "standby_database"


def test_tb04_26p_non_loopback_refused_without_opt_in() -> None:
    error = _verify_refusal(identity=_identity_reader(server_addr="10.0.0.5"))
    assert error.reason == "non_loopback_server"


def test_tb04_26q_remote_requires_dedicated_role() -> None:
    error = _verify_refusal(
        identity=_identity_reader(server_addr="10.0.0.5", role="postgres"),
        allow_remote=True,
    )
    assert error.reason == "test_role_not_dedicated"


def test_tb04_26q_dedicated_role_accepted_on_remote() -> None:
    _verify(
        identity=_identity_reader(server_addr="10.0.0.5", role="smartocr_test_ci"),
        allow_remote=True,
    )  # no raise


def test_tb04_26f_unknown_tables_refused() -> None:
    error = _verify_refusal(catalog=_catalog_reader(tables=frozenset({"accounts", "orders"})))
    assert error.reason == "unknown_tables_present"
    assert "orders" in str(error)


def test_tb04_26m_unknown_schemas_refused() -> None:
    error = _verify_refusal(
        catalog=_catalog_reader(schemas=frozenset({"public", "sales", "pg_catalog"}))
    )
    assert error.reason == "unknown_schemas_present"
    assert "sales" in str(error)


def test_tb04_26n_view_is_unexpected_object() -> None:
    error = _verify_refusal(catalog=_catalog_reader(views=frozenset({"sales_view"})))
    assert error.reason == "unexpected_objects_present"


def test_tb04_26n_sequence_is_unexpected_object() -> None:
    error = _verify_refusal(catalog=_catalog_reader(sequences=frozenset({"orders_seq"})))
    assert error.reason == "unexpected_objects_present"


def test_tb04_26o_extension_refused() -> None:
    error = _verify_refusal(
        catalog=_catalog_reader(extensions=frozenset({"plpgsql", "vector"}))
    )
    assert error.reason == "unexpected_extensions_present"


def test_clean_disposable_target_passes_all_layers() -> None:
    for loopback in ("127.0.0.1", "::1", None):  # loopback or unix socket
        _verify(identity=_identity_reader(server_addr=loopback))  # no raise
    _verify(identity=_identity_reader(role="postgres", server_addr="127.0.0.1"))  # no role rule on loopback


# --- Fixture behaviour ------------------------------------------------------------


def test_tb04_26i_no_url_skips_before_any_guard_call(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SMARTOCR_TEST_DATABASE_URL", raising=False)
    monkeypatch.delenv("SMARTOCR_TEST_ALLOW_DESTRUCTIVE", raising=False)
    with pytest.raises(pytest.skip.Exception) as excinfo:
        conftest._resolve_database_url()
    assert "This is a skip, not a pass." in str(excinfo.value)


def test_tb04_26r_alembic_config_target_binding() -> None:
    config = conftest._build_alembic_config("postgresql+psycopg2://localhost:5433/smartocr_r01_test")
    assert config.get_main_option("sqlalchemy.url")  # non-empty: env.py fallback unreachable
    assert "smartocr_r01_test" in config.get_main_option("sqlalchemy.url")


def test_tb04_26r_alembic_config_escapes_percent() -> None:
    url = "postgresql+psycopg2://u:p%40ss@localhost:5433/smartocr_r01_test"
    config = conftest._build_alembic_config(url)
    # get_main_option interpolates, so the original URL round-trips exactly:
    # the stored "%%" escaping makes the value ConfigParser-safe.
    assert config.get_main_option("sqlalchemy.url") == url
    stored = config.file_config.get(
        config.config_ini_section, "sqlalchemy.url", raw=True
    )
    assert "%%" in stored  # escaped in ConfigParser storage


# --- T-B04-31: unit/database classification (B04-R04, DEF-B04-06) -------------


def _module_marks(name: str) -> list[str]:
    import importlib

    module = importlib.import_module(name)
    pytestmark = getattr(module, "pytestmark", [])
    marks = pytestmark if isinstance(pytestmark, list) else [pytestmark]
    return [getattr(mark, "name", "") for mark in marks]


def test_tb04_31_db_marker_registered_in_pyproject() -> None:
    import tomllib
    from pathlib import Path

    pyproject = Path(__file__).resolve().parents[1] / "pyproject.toml"
    with pyproject.open("rb") as handle:
        config = tomllib.load(handle)
    markers = config["tool"]["pytest"]["ini_options"]["markers"]
    assert any(str(marker).startswith("db:") for marker in markers)


def test_tb04_31_db_modules_carry_the_marker() -> None:
    for name in (
        "test_db_session",
        "test_migrations",
        "test_core_schema",
        "test_constraint_catalog",
        "test_migration_steps",  # T-B04-28 (DEF-B04-03)
        "test_b05_s2_uow_db",  # B05-S2 unit of work on PostgreSQL
        "test_b05_s3_document_repository_db",  # B05-S3 document repository
        "test_b05_s4_folder_repository_db",  # B05-S4 folder repository
        "test_b05_s5_ocr_job_repository_db",  # B05-S5 OCR job repository
        "test_b05_s6_upload_service_db",  # B05-S6 upload saga
        "test_b05_s6_ocr_service_db",  # B05-S6 OCR submission service
        "test_d05_attempt_recording_db",  # D05/D06/E02 attempt recording
        "test_e02_result_reader_db",  # E02/E05 result reader
        "test_f05_report_repository_db",  # F05 account snapshot
        "test_c06_object_audit_db",  # C06 object audit (dry run)
        "test_mvp_workflow_db",  # synthetic end-to-end demonstration
        "test_c05_document_service_db",  # C05 document management service
    ):
        assert "db" in _module_marks(name), f"{name} must be marked db"
    # These modules are pure unit: no db marker, they run without a database.
    for name in (
        "test_db_guard",
        "test_b05_s2_uow",
        "test_b05_s3_document_repository",
        "test_b05_s4_folder_repository",
        "test_b05_s5_ocr_job_repository",
        "test_b05_s6_upload_service",
        "test_e02_result_reader",
    ):
        assert "db" not in _module_marks(name), f"{name} must not be marked db"
