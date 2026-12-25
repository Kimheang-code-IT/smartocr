"""A real worker process with a SYNTHETIC engine, for the crash and shutdown tests.

Started by ``test_d06_worker_db.py`` as ``python -m tests.worker_process <mode>``:

* ``hang``: prints ``PROCESSING`` and then never finishes its page;
* ``slow``: prints ``PROCESSING`` and finishes its page after one second.
"""

from __future__ import annotations

import io
import os
import sys
import threading
import time

from app.db.session import create_db_engine, create_session_factory
from app.db.uow import unit_of_work_factory
from app.modules.ocr.processing import AttemptPolicy
from worker.loop import Worker
from worker.main import make_worker_id, run_until_stopped, stop_on_signals
from worker.settings import WorkerSettings

POLICY = AttemptPolicy(
    max_attempts=3,
    backoff_base_seconds=0.01,
    backoff_multiplier=1.0,
    backoff_max_seconds=0.01,
    max_pages=10,
    max_raw_bytes_per_page=10_000,
    normal_form="NFC",
    normalization_policy_version="test-v1",
)


class OnePage:
    page_number = 1

    def open(self):
        return io.BytesIO(b"synthetic page")


class SyntheticEngine:
    def __init__(self, mode: str) -> None:
        self._mode = mode

    def recognize(self, image, *, page_number):
        print("PROCESSING", flush=True)
        time.sleep(600 if self._mode == "hang" else 1)
        return b"text from the worker process"


def main() -> int:
    mode = sys.argv[1]
    settings = WorkerSettings(
        lease_seconds=1.5,
        heartbeat_seconds=0.3,
        poll_seconds=0.05,
        recovery_seconds=0.2,
        shutdown_grace_seconds=1 if mode == "hang" else 20,
    )
    engine = create_db_engine(os.environ["SMARTOCR_TEST_DATABASE_URL"], pool_size=3, max_overflow=0)
    stop = threading.Event()
    stop_on_signals(stop)
    worker = Worker(
        worker_id=make_worker_id(),
        uow_factory=unit_of_work_factory(create_session_factory(engine)),
        engine=SyntheticEngine(mode),
        pages_for=lambda claimed: [OnePage()],
        policy=POLICY,
        settings=settings,
    )
    return run_until_stopped(worker, stop, grace_seconds=settings.shutdown_grace_seconds)


if __name__ == "__main__":
    sys.exit(main())
