"""Regular cleaning beside the OCR loop (DEC-33): the files of
documents that people deleted for good, and old OCR runs. It never empties the trash (DEC-37).

It has its own thread, so a long OCR job does not delay it. Every step can run in
several workers at once and can be repeated safely.
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable

from app.db.uow import UnitOfWork
from app.modules.documents.object_cleanup import DeletionQueue
from app.modules.ocr.history import remove_expired_runs
from app.shared.storage.port import StoragePort
from worker.settings import WorkerSettings

logger = logging.getLogger(__name__)


def clean_once(uow_factory: Callable[[], UnitOfWork], storage: StoragePort, settings: WorkerSettings) -> None:
    files = DeletionQueue(uow_factory).run_once(
        storage,
        limit=settings.cleanup_batch,
        max_attempts=settings.cleanup_max_attempts,
        min_age_seconds=settings.cleanup_min_age_seconds,
    )
    with uow_factory() as uow:
        runs = remove_expired_runs(uow.session)
    if files.deleted or files.failed or runs:
        logger.info("cleanup files_deleted=%d files_failed=%d runs=%d", files.deleted, files.failed, runs)


def start_housekeeping(
    stop: threading.Event,
    uow_factory: Callable[[], UnitOfWork],
    storage: StoragePort,
    settings: WorkerSettings,
) -> threading.Thread:
    def run() -> None:
        while not stop.is_set():
            try:
                clean_once(uow_factory, storage, settings)
            except Exception as error:  # noqa: BLE001 - try again at the next round
                logger.error("cleanup_error error=%s", type(error).__name__)
            stop.wait(settings.cleanup_seconds)

    thread = threading.Thread(target=run, name="housekeeping", daemon=True)
    thread.start()
    return thread
