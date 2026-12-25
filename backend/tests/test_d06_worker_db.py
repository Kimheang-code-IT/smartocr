"""D03/D04/D06 end-to-end tests: real worker loops against real PostgreSQL.

Spec: docs/09-implementation/backend/D03-D04-D06-queue-worker-2026-12-23.md
AI-written under DEC-32. The OCR engine and the page source are SYNTHETIC and
storage is the in-memory fake, so these tests prove the queue, not OCR.
"""

from __future__ import annotations

import io
import os
import signal
import subprocess
import sys
import threading
import time
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.db.session import create_db_engine, create_session_factory
from app.db.uow import unit_of_work_factory
from app.modules.ocr.processing import TransientEngineError
from tests.test_d03_queue_db import add_job, attempts, job_row, sql
from tests.test_d05_attempt_recording_db import world  # noqa: F401 - pytest fixture
from tests.worker_process import POLICY
from worker.loop import Worker
from worker.settings import WorkerSettings

pytestmark = pytest.mark.db

FAST = dict(lease_seconds=1.5, heartbeat_seconds=0.3, poll_seconds=0.02, recovery_seconds=0.1)
BACKEND = Path(__file__).resolve().parents[1]


class StoredPage:
    """SYNTHETIC: every page hands the engine the stored original."""

    def __init__(self, storage, key, number):
        self.page_number, self._storage, self._key = number, storage, key

    def open(self):
        return self._storage.get(self._key)


class FakeEngine:
    def __init__(self, action=lambda: None):
        self._action = action

    def recognize(self, image, *, page_number):
        assert image.read(5) == b"%PDF-"
        self._action()
        return f"page {page_number}".encode()


@pytest.fixture()
def make_worker(world, database_url):
    """Workers on their own connection pool, like separate processes."""
    engine = create_db_engine(database_url, pool_size=20, max_overflow=0)

    def make(name="w", action=lambda: None, pages=(1,), **settings) -> Worker:
        return Worker(
            worker_id=name,
            uow_factory=unit_of_work_factory(create_session_factory(engine)),
            engine=FakeEngine(action),
            pages_for=lambda c: [StoredPage(world.storage, c.storage_key, n) for n in pages],
            policy=POLICY,
            settings=WorkerSettings(**{**FAST, **settings}),
        )

    yield make
    engine.dispose()


def wait_for(condition, seconds=15):
    end = time.monotonic() + seconds
    while not condition():
        assert time.monotonic() < end, "timed out"
        time.sleep(0.02)


def test_d06_run_01_many_workers_process_every_job_exactly_once(world, make_worker):
    jobs = [world.start()] + [add_job(world) for _ in range(23)]
    stop = threading.Event()
    threads = [
        threading.Thread(
            target=make_worker(f"w{n}", action=lambda: time.sleep(0.01), pages=(2, 1)).run,
            args=(stop,),
        )
        for n in range(6)
    ]
    for t in threads:
        t.start()
    try:
        wait_for(lambda: sql(world, "SELECT 1 FROM ocr_jobs WHERE status<>'completed'") == [], 40)
    finally:
        stop.set()
        for t in threads:
            t.join()
    rows = sql(world, "SELECT job_id, worker_id, outcome FROM ocr_job_attempts")
    assert Counter(r["job_id"] for r in rows) == Counter(jobs)  # one attempt per job
    assert {r["outcome"] for r in rows} == {"completed"}
    assert len({r["worker_id"] for r in rows}) > 1  # the work really was shared
    assert len(sql(world, "SELECT 1 FROM page_results")) == 2 * len(jobs)


def test_d06_run_02_temporary_failures_stop_at_the_attempt_limit(world, make_worker):
    job_id = world.start(max_attempts=3)

    def fail():
        raise TransientEngineError("synthetic outage")

    worker, stop = make_worker(action=fail), threading.Event()
    thread = threading.Thread(target=worker.run, args=(stop,))
    thread.start()
    try:
        wait_for(lambda: job_row(world, job_id)["status"] == "failed")
        time.sleep(0.3)  # it must stay failed
    finally:
        stop.set()
        thread.join()
    assert job_row(world, job_id)["last_error_code"] == "engine_transient"
    assert [a["outcome"] for a in attempts(world, job_id)] == ["retry", "retry", "failed"]


def test_d06_run_07_text_postgresql_cannot_store_fails_at_once(world, make_worker):
    """A NUL character is valid UTF-8, but PostgreSQL refuses it: do not retry."""
    job_id = world.start()
    worker = make_worker()
    worker._engine = SimpleNamespace(recognize=lambda image, *, page_number: b"a\x00b")
    worker.run_once()
    row = job_row(world, job_id)
    assert (row["status"], row["last_error_code"]) == ("failed", "invalid_output")
    assert len(attempts(world, job_id)) == 1


def test_d06_run_03_heartbeat_keeps_a_job_longer_than_its_lease(world, make_worker):
    job_id = world.start()
    slow = make_worker("slow", action=lambda: time.sleep(3))  # twice the lease
    other = make_worker("other")
    stop = threading.Event()
    thread = threading.Thread(target=slow.run_once)
    thread.start()
    wait_for(lambda: job_row(world, job_id)["status"] == "processing")
    rival = threading.Thread(target=other.run, args=(stop,))
    rival.start()  # tries to recover and claim the whole time
    thread.join()
    stop.set()
    rival.join()
    assert job_row(world, job_id)["status"] == "completed"
    assert [a["worker_id"] for a in attempts(world, job_id)] == ["slow"]


def test_d06_run_04_a_worker_that_lost_its_lease_stops_before_the_next_page(world, make_worker):
    job_id = world.start()
    calls = []

    def lose_the_lease():
        calls.append(1)
        sql(world, "UPDATE ocr_jobs SET lease_token=gen_random_uuid() WHERE id=:j", j=job_id)
        time.sleep(1)  # longer than one heartbeat

    assert make_worker(action=lose_the_lease, pages=(1, 2, 3)).run_once() is True
    assert len(calls) == 1  # pages 2 and 3 were not sent to the engine
    assert sql(world, "SELECT 1 FROM page_results") == []


def test_d06_run_05_an_attempt_over_its_deadline_is_retried(world, make_worker):
    job_id = world.start()
    worker = make_worker(
        action=lambda: time.sleep(0.6), pages=(1, 2, 3), attempt_deadline_seconds=0.5
    )
    worker.run_once()
    row = job_row(world, job_id)
    assert (row["status"], row["last_error_code"]) == ("queued", "attempt_deadline")


def test_d06_run_06_an_engine_stuck_past_the_deadline_loses_the_job(world, make_worker):
    """The heartbeat must not keep a stuck job alive forever."""
    job_id = world.start()
    release = threading.Event()
    stuck = make_worker(
        "stuck", action=lambda: release.wait(30), attempt_deadline_seconds=0.5
    )
    thread = threading.Thread(target=stuck.run_once)
    thread.start()
    try:
        wait_for(lambda: job_row(world, job_id)["status"] == "processing")
        healthy = make_worker("healthy")

        def rescued():
            healthy.recover_if_due()
            healthy.run_once()
            return job_row(world, job_id)["status"] == "completed"

        wait_for(rescued)
    finally:
        release.set()  # the stuck engine answers at last; its result is refused
        thread.join()
    assert [(a["worker_id"], a["outcome"]) for a in attempts(world, job_id)] == [
        ("stuck", "lease_expired"),
        ("healthy", "completed"),
    ]
    assert len(sql(world, "SELECT 1 FROM page_results")) == 1


# -- real processes ------------------------------------------------------------------


@pytest.fixture()
def start_process(database_url):
    started = []

    def start(mode: str) -> subprocess.Popen:
        process = subprocess.Popen(
            [sys.executable, "-m", "tests.worker_process", mode],
            cwd=BACKEND,
            env={**os.environ, "SMARTOCR_TEST_DATABASE_URL": database_url},
            stdout=subprocess.PIPE,
            text=True,
        )
        started.append(process)
        assert process.stdout.readline().strip() == "PROCESSING"
        return process

    yield start
    for process in started:
        process.kill()
        process.wait()
        process.stdout.close()


def test_d06_proc_01_a_killed_worker_is_replaced(world, make_worker, start_process):
    """Kill a real process in the middle of a page (no chance to clean up)."""
    job_id = world.start()
    victim = start_process("hang")
    victim.kill()
    victim.wait()
    assert job_row(world, job_id)["status"] == "processing"  # looks busy, but nobody works on it

    worker = make_worker("rescuer")

    def rescued():
        worker.recover_if_due()
        worker.run_once()
        return job_row(world, job_id)["status"] == "completed"

    wait_for(rescued)
    first, second = attempts(world, job_id)
    assert first["outcome"] == "lease_expired"
    assert (second["worker_id"], second["outcome"]) == ("rescuer", "completed")
    assert len(sql(world, "SELECT 1 FROM page_results")) == 1


@pytest.mark.skipif(os.name == "nt", reason="POSIX signals")
def test_d06_proc_02_sigterm_finishes_the_current_job_and_takes_no_new_one(world, start_process):
    first, second = world.start(), add_job(world)
    process = start_process("slow")
    process.send_signal(signal.SIGTERM)
    assert process.wait(timeout=15) == 0
    assert job_row(world, first)["status"] == "completed"
    assert job_row(world, second)["status"] == "queued"


@pytest.mark.skipif(os.name == "nt", reason="POSIX signals")
def test_d06_proc_03_sigterm_does_not_wait_forever(world, start_process):
    job_id = world.start()
    process = start_process("hang")
    process.send_signal(signal.SIGTERM)
    assert process.wait(timeout=15) == 1  # the grace period is one second here
    assert job_row(world, job_id)["status"] == "processing"  # recovery will release it
