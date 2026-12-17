"""Unit tests for scripts/run_db_tests.py (no database, no server).

Spec: docs/09-implementation/backend/ISO-repro-integration-2026-12-17.md §2
AI-written under DEC-26. Checks that the runner's generated target always
satisfies the existing B04-R01 guard instead of bypassing it.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

from tests import db_guard

_PATH = Path(__file__).resolve().parent.parent / "scripts" / "run_db_tests.py"
_spec = importlib.util.spec_from_file_location("run_db_tests", _PATH)
runner = importlib.util.module_from_spec(_spec)
sys.modules["run_db_tests"] = runner  # dataclasses need the module registered
assert _spec.loader is not None
_spec.loader.exec_module(runner)


@pytest.mark.parametrize("token", ["0000abcd", "deadbeef", "12345678"])
def test_runner_01_generated_target_passes_the_guards_url_rules(token):
    name = runner.database_name(token)
    assert db_guard.DISPOSABLE_NAME.match(name) and name not in db_guard.PROTECTED_NAMES
    target = db_guard.authorize(runner.database_url(55432, name), "yes")
    assert target is not None


def test_runner_02_url_carries_no_password_and_loopback_only():
    url = runner.database_url(5555, runner.database_name("abcd1234"))
    assert "@127.0.0.1:5555/" in url and ":" not in url.split("//", 1)[1].split("@", 1)[0]


def test_runner_03_child_env_drops_inherited_test_variables(monkeypatch):
    monkeypatch.setenv("SMARTOCR_TEST_DATABASE_URL", "postgresql://someone@prod-host/smartocr")
    monkeypatch.setenv("SMARTOCR_TEST_ALLOW_REMOTE_SERVER", "yes")
    env = runner._child_env("postgresql+psycopg2://postgres@127.0.0.1:1/x_test")
    assert env["SMARTOCR_TEST_DATABASE_URL"].endswith("@127.0.0.1:1/x_test")
    assert env["SMARTOCR_TEST_ALLOW_DESTRUCTIVE"] == "yes"
    assert "SMARTOCR_TEST_ALLOW_REMOTE_SERVER" not in env


def test_runner_04_junit_counts_are_read_from_the_report(tmp_path):
    report = tmp_path / "junit.xml"
    report.write_text(
        '<testsuites><testsuite tests="10" failures="1" errors="1" skipped="2"/></testsuites>'
    )
    counts = runner.read_junit(report)
    assert (counts.passed, counts.failures, counts.errors, counts.skipped) == (6, 1, 1, 2)
    assert runner.read_junit(tmp_path / "missing.xml") is None


def test_runner_05_missing_binaries_stop_before_anything_is_created(monkeypatch, tmp_path):
    monkeypatch.delenv("SMARTOCR_PG_BIN", raising=False)
    monkeypatch.setenv("PATH", str(tmp_path))
    assert runner.main(["--pg-bin", str(tmp_path)]) == runner.SETUP_NO_BINARIES
