"""Start and stop the OCR worker process (V2.0 D03.06).

``python -m worker.main`` cannot do real OCR yet: that needs the OCR engine and page
renderer (Kimheang) and the R2 storage adapter, so it says so and exits instead of
pretending. On a developer's computer, ``DEVELOPMENT_OCR_ENGINE=true`` runs it with
the labelled placeholder of ``development.py`` (DEC-33).
"""

from __future__ import annotations

import logging
import os
import signal
import socket
import sys
import threading
import uuid

from app.core.config import Settings, get_settings
from app.db.session import create_db_engine, create_session_factory
from app.db.uow import unit_of_work_factory
from app.modules.ocr.processing import AttemptPolicy
from app.services import build_storage
from worker.development import DevelopmentEngine, stored_pages
from worker.housekeeping import start_housekeeping
from worker.loop import Worker
from worker.settings import WorkerSettings


def make_worker_id() -> str:
    """Different for every start, so the attempt history shows who did what."""
    return f"{socket.gethostname()}-{os.getpid()}-{uuid.uuid4().hex[:8]}"


def stop_on_signals(stop: threading.Event) -> None:
    """SIGTERM (``docker stop``) and SIGINT (Ctrl+C) ask the worker to stop."""
    for number in (signal.SIGTERM, signal.SIGINT):
        signal.signal(number, lambda *_: stop.set())


def run_until_stopped(worker: Worker, stop: threading.Event, *, grace_seconds: float) -> int:
    """Run ``worker`` until ``stop`` is set; return the process exit status.

    The loop runs in a daemon thread. After ``stop``, the current job gets
    ``grace_seconds`` to finish (exit status 0). If it does not, the process
    exits anyway (status 1): the lease runs out and recovery requeues the job.
    """
    thread = threading.Thread(target=worker.run, args=(stop,), name="ocr-loop", daemon=True)
    thread.start()
    while thread.is_alive() and not stop.wait(0.5):
        pass
    if not stop.is_set():
        return 1  # the loop ended although nobody asked it to
    thread.join(timeout=grace_seconds)
    return 1 if thread.is_alive() else 0


def attempt_policy(settings: Settings) -> AttemptPolicy:
    """The approved retry values (AD-17): 3 attempts, 10 s and 30 s apart, 50 pages."""
    return AttemptPolicy(
        max_attempts=settings.ocr_max_attempts,
        backoff_base_seconds=10,
        backoff_multiplier=3,
        backoff_max_seconds=30,
        max_pages=50,
        max_raw_bytes_per_page=1024 * 1024,
        normal_form="NFC",
        normalization_policy_version="v1",
    )


def main() -> int:
    settings = get_settings()
    if not settings.development_ocr_engine:
        print(
            "The OCR worker cannot start yet: there is no OCR engine adapter, page "
            "renderer or R2 storage adapter. See worker/README.md.",
            file=sys.stderr,
        )
        return 2
    logging.basicConfig(level=settings.log_level.upper())
    logging.getLogger(__name__).warning("The placeholder engine is on. It does NOT read documents.")
    timing = WorkerSettings()
    engine = create_db_engine(settings.database_url)
    uow_factory = unit_of_work_factory(create_session_factory(engine))
    storage = build_storage(settings)
    worker = Worker(
        worker_id=make_worker_id(), uow_factory=uow_factory, engine=DevelopmentEngine(),
        pages_for=stored_pages(storage), policy=attempt_policy(settings), settings=timing,
    )
    stop = threading.Event()
    stop_on_signals(stop)
    start_housekeeping(stop, uow_factory, storage, timing)
    try:
        return run_until_stopped(worker, stop, grace_seconds=timing.shutdown_grace_seconds)
    finally:
        engine.dispose()


if __name__ == "__main__":
    sys.exit(main())
