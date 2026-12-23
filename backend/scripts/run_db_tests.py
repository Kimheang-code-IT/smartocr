"""Run the backend test suite against a throw-away PostgreSQL cluster.

Repository-owned version of the procedure first recorded in EV-2026-12-14-01
(previously a session-local shell script). It automates ONLY the operator
steps that ``tests/README.md`` already describes; every safety layer of the
B04-R01 guard (``tests/db_guard.py``) still runs unchanged inside pytest.

What it does, in order:

1. Creates a NEW temporary directory and initialises a PostgreSQL cluster in
   it (``initdb``), owned by this run only.
2. Starts it on **127.0.0.1 only**, on a free port, with ``trust`` auth
   limited to that loopback listener. No password exists, so none can leak.
3. Creates ``smartocr_run_test_<random>`` and sets the operator markers
   ``smartocr.test_disposable = 'yes'`` and ``smartocr.test_provisioned_at``.
   (This script IS the operator here; the test suite still never sets them.)
4. Runs ``python -m pytest`` with ``SMARTOCR_TEST_DATABASE_URL`` and
   ``SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes`` set in the **child process only**.
5. Prints, and optionally writes (``--report``), an evidence summary: date,
   platform, Python and PostgreSQL versions, git commit and dirty state,
   command, counts from JUnit XML, exit status.
6. Always stops that cluster and deletes that directory, and nothing else.

It never reads or connects to any other database: there is no URL option.
Existing ``SMARTOCR_TEST_*`` variables in your shell are ignored for the run.

Requirements: PostgreSQL server binaries (``initdb``, ``pg_ctl``) on PATH,
in ``SMARTOCR_PG_BIN`` or given with ``--pg-bin``; the backend virtualenv.

Usage (from ``backend/``)::

    python scripts/run_db_tests.py                      # whole suite
    python scripts/run_db_tests.py -- -m db -q          # pytest arguments after --
    python scripts/run_db_tests.py --report run.md      # also write the evidence file

Exit status: pytest's own exit status, or 90-94 for a setup failure (see
``SETUP_*`` below), in which case no test ran.

Status: AI-drafted under ``DEC-26``; student review pending. CI use is
Kimheang's decision (``B-08``); this script adds no dependency and no service.
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import platform
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
SETUP_NO_BINARIES = 90
SETUP_INITDB = 91
SETUP_START = 92
SETUP_PROVISION = 93
SETUP_STOP = 94


@dataclass(frozen=True)
class RunCounts:
    tests: int
    failures: int
    errors: int
    skipped: int

    @property
    def passed(self) -> int:
        return self.tests - self.failures - self.errors - self.skipped


def database_name(token: str) -> str:
    """A name the guard's disposable pattern accepts and no one else uses."""
    return f"smartocr_run_test_{token}"


def database_url(port: int, name: str) -> str:
    # Loopback, trust auth, no password: nothing secret in the URL.
    return f"postgresql+psycopg2://postgres@127.0.0.1:{port}/{name}"


def read_junit(path: Path) -> RunCounts | None:
    if not path.exists():
        return None
    root = ET.parse(path).getroot()
    suites = [root] if root.tag == "testsuite" else list(root.iter("testsuite"))
    total = {"tests": 0, "failures": 0, "errors": 0, "skipped": 0}
    for suite in suites:
        for key in total:
            total[key] += int(suite.get(key, 0))
    return RunCounts(**total)


def find_binaries(explicit: str | None) -> Path | None:
    for candidate in (explicit, os.environ.get("SMARTOCR_PG_BIN")):
        if candidate and (Path(candidate) / _exe("initdb")).exists():
            return Path(candidate)
    found = shutil.which("initdb")
    return Path(found).parent if found else None


def _exe(name: str) -> str:
    return f"{name}.exe" if os.name == "nt" else name


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _git(*args: str) -> str:
    try:
        return subprocess.run(
            ["git", *args], cwd=BACKEND, capture_output=True, text=True, check=True
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def _provision(port: int, name: str) -> str:
    import psycopg2  # the backend's existing driver

    conn = psycopg2.connect(host="127.0.0.1", port=port, user="postgres", dbname="postgres")
    try:
        conn.autocommit = True
        with conn.cursor() as cur:
            cur.execute(f'CREATE DATABASE "{name}"')
            cur.execute(f"ALTER DATABASE \"{name}\" SET smartocr.test_disposable = 'yes'")
            cur.execute(
                f'ALTER DATABASE "{name}" SET smartocr.test_provisioned_at = %s',
                (dt.datetime.now(dt.timezone.utc).isoformat(),),
            )
            cur.execute("SHOW server_version")
            return str(cur.fetchone()[0])
    finally:
        conn.close()


def _child_env(url: str) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("SMARTOCR_TEST_")}
    env["SMARTOCR_TEST_DATABASE_URL"] = url
    env["SMARTOCR_TEST_ALLOW_DESTRUCTIVE"] = "yes"
    return env


def _report(lines: dict[str, str], report: Path | None) -> None:
    text = "\n".join(
        ["# Disposable PostgreSQL test run", "", "| Item | Value |", "|---|---|"]
        + [f"| {key} | {value} |" for key, value in lines.items()]
    ) + "\n"
    print("\n" + text)
    if report is not None:
        report.write_text(text, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--pg-bin", help="directory containing initdb and pg_ctl")
    parser.add_argument("--report", type=Path, help="also write the evidence summary here")
    parser.add_argument("pytest_args", nargs=argparse.REMAINDER, help="arguments after -- go to pytest")
    args = parser.parse_args(argv)
    pytest_args = [a for a in args.pytest_args if a != "--"] or ["-q"]

    pg_bin = find_binaries(args.pg_bin)
    if pg_bin is None:
        print("PostgreSQL binaries not found (PATH, SMARTOCR_PG_BIN or --pg-bin). No test ran.")
        return SETUP_NO_BINARIES

    started = dt.datetime.now(dt.timezone.utc)
    run = _Run(pg_bin=pg_bin, work=Path(tempfile.mkdtemp(prefix="smartocr-pgtest-")),
               port=_free_port(), name=database_name(secrets.token_hex(4)))
    try:
        status = run.execute(pytest_args)
    finally:
        stopped, cleaned = run.cleanup()
    if not stopped:
        status = SETUP_STOP
    _report(
        {
            "Started (UTC)": started.isoformat(timespec="seconds"),
            "Platform": f"{platform.system()} {platform.release()} {platform.machine()}",
            "Python": platform.python_version(),
            "PostgreSQL": run.server_version,
            "Git commit": _git("rev-parse", "--short", "HEAD"),
            "Uncommitted changes": "yes" if _git("status", "--porcelain") not in ("", "unknown") else "no",
            "Database": f"{run.name} on 127.0.0.1 (disposable, marked)",
            "pytest arguments": " ".join(pytest_args),
            "Result": (f"{run.counts.passed} passed, {run.counts.failures} failed, "
                       f"{run.counts.errors} errors, {run.counts.skipped} skipped"
                       if run.counts else "no test results"),
            "Exit status": str(status),
            "Cleanup": "server stopped, directory deleted" if (stopped and cleaned)
                       else f"INCOMPLETE: check {run.work}",
        },
        args.report,
    )
    return status


class _Run:
    """One cluster, one database, one pytest run; cleans up only its own directory."""

    def __init__(self, *, pg_bin: Path, work: Path, port: int, name: str) -> None:
        self.pg_bin, self.work, self.port, self.name = pg_bin, work, port, name
        self.data, self.log = work / "data", work / "server.log"
        self.pg_ctl = str(pg_bin / _exe("pg_ctl"))
        self.server_started = False
        self.server_version = "not started"
        self.counts: RunCounts | None = None

    def execute(self, pytest_args: list[str]) -> int:
        init = subprocess.run(
            [str(self.pg_bin / _exe("initdb")), "-D", str(self.data), "-U", "postgres",
             "--auth=trust", "--encoding=UTF8", "--locale=C"],
            capture_output=True, text=True,
        )
        if init.returncode != 0:
            print("initdb failed:\n" + init.stderr)
            return SETUP_INITDB
        sockets = "" if os.name == "nt" else str(self.work)
        options = f"-p {self.port} -c listen_addresses=127.0.0.1 -c unix_socket_directories='{sockets}'"
        start = subprocess.run(
            [self.pg_ctl, "-D", str(self.data), "-o", options, "-w", "-l", str(self.log), "start"],
            capture_output=True, text=True,
        )
        self.server_started = start.returncode == 0 or self.data.joinpath("postmaster.pid").exists()
        if start.returncode != 0:
            print("the server did not start; log:\n" + (self.log.read_text() if self.log.exists() else ""))
            return SETUP_START
        try:
            self.server_version = _provision(self.port, self.name)
        except Exception as error:  # noqa: BLE001 - reported by type only, then cleaned up
            print(f"provisioning failed: {type(error).__name__}")
            return SETUP_PROVISION
        junit = self.work / "junit.xml"
        command = [sys.executable, "-m", "pytest", "-p", "no:cacheprovider",
                   f"--junitxml={junit}", *pytest_args]
        status = subprocess.run(
            command, cwd=BACKEND, env=_child_env(database_url(self.port, self.name))
        ).returncode
        self.counts = read_junit(junit)
        return status

    def cleanup(self) -> tuple[bool, bool]:
        """Stop this run's server, then delete this run's directory only."""
        stopped = True
        if self.server_started:
            stopped = subprocess.run(
                [self.pg_ctl, "-D", str(self.data), "-m", "fast", "-w", "stop"], capture_output=True
            ).returncode == 0
        if stopped:  # never delete the data directory under a running server
            shutil.rmtree(self.work, ignore_errors=True)
        return stopped, not self.work.exists()

if __name__ == "__main__":
    sys.exit(main())
