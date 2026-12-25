"""Start and stop the OCR worker process (V2.0 D03.06).

``run_until_stopped`` is complete and tested. ``python -m worker.main`` cannot
process anything yet: it needs the real OCR engine and page renderer (Kimheang)
and the R2 storage adapter, so it says so and exits instead of pretending.
"""

from __future__ import annotations

import os
import signal
import socket
import sys
import threading
import uuid

from worker.loop import Worker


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


def main() -> int:
    print(
        "The OCR worker cannot start yet: there is no OCR engine adapter, page "
        "renderer or R2 storage adapter. See worker/README.md.",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
