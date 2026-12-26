"""The worker loop: recover, claim, process, repeat (V2.0 D03.06/D04/D06).

One ``Worker`` handles one job at a time. To process more jobs in parallel,
start more worker processes; the queue makes sure they never share a job.

While a job runs there are two threads:

* the **loop thread** runs the OCR attempt and records its outcome;
* the **heartbeat thread** renews the lease on its own connection, because the
  loop thread can be busy with one page for minutes.

No database transaction is open while OCR runs. If this process dies, nobody
renews the lease, it runs out, and another worker's recovery sweep takes over.

Logs contain job ids, counts and exception class names only. Exception text is
left out because it can hold SQL values, storage keys or document text.

Status: AI-drafted under ``DEC-32``; the owner's line-by-line review is pending.
"""

from __future__ import annotations

import logging
import random
import threading
import time
from collections.abc import Callable, Iterable, Iterator

from app.db.uow import UnitOfWork
from app.modules.ocr.attempts import (
    ClaimedJob,
    ConflictingReplay,
    StaleAttempt,
    process_claimed_job,
)
from app.modules.ocr.processing import (
    AttemptAbandoned,
    AttemptDeadlineExceeded,
    AttemptPolicy,
    OcrEngine,
    PageSource,
)
from app.modules.ocr.queue import claim_next, recover_expired, renew
from worker.settings import WorkerSettings

logger = logging.getLogger(__name__)


class Heartbeat:
    """Keeps one job's lease alive while the job runs. Use it with ``with``."""

    def __init__(
        self,
        claimed: ClaimedJob,
        *,
        claimed_at: float,
        uow_factory: Callable[[], UnitOfWork],
        settings: WorkerSettings,
    ) -> None:
        self._claimed = claimed
        self._uow_factory = uow_factory
        self._settings = settings
        # time.monotonic() only measures durations inside this process. When
        # the lease really ends is decided by the database clock.
        self._last_renewed = claimed_at
        self._deadline = claimed_at + settings.attempt_deadline_seconds
        self._stop = threading.Event()
        self._lost = threading.Event()
        self._thread = threading.Thread(target=self._run, name="ocr-heartbeat", daemon=True)

    def __enter__(self) -> Heartbeat:
        self._thread.start()
        return self

    def __exit__(self, *_: object) -> None:
        self._stop.set()
        # Do not wait forever if the database hangs. A renewal that arrives
        # after the job was recorded matches no row and changes nothing.
        self._thread.join(timeout=self._settings.heartbeat_seconds)

    def check(self) -> None:
        """Called before each page: stop early instead of wasting GPU time."""
        if self._lost.is_set():
            raise AttemptAbandoned("the lease was lost")
        if time.monotonic() >= self._deadline:
            raise AttemptDeadlineExceeded("the attempt ran too long")

    def _run(self) -> None:
        while not self._stop.wait(self._settings.heartbeat_seconds):
            now = time.monotonic()
            if now >= self._deadline:
                # The engine may be stuck inside one page. Stop renewing, so the
                # lease runs out and another worker can take the job.
                logger.warning("ocr_attempt_deadline job=%s", self._claimed.job_id)
                return
            try:
                with self._uow_factory() as uow:
                    held = renew(
                        uow.session, self._claimed, lease_seconds=self._settings.lease_seconds
                    )
            except Exception as error:  # noqa: BLE001 - try again at the next beat
                logger.warning(
                    "ocr_renew_error job=%s error=%s", self._claimed.job_id, type(error).__name__
                )
                held = time.monotonic() - self._last_renewed < self._settings.lease_seconds
            else:
                if held:
                    self._last_renewed = now
            if not held:
                self._lost.set()
                logger.warning("ocr_lease_lost job=%s", self._claimed.job_id)
                return


class Worker:
    """Takes jobs from the queue until it is told to stop."""

    def __init__(
        self,
        *,
        worker_id: str,
        uow_factory: Callable[[], UnitOfWork],
        engine: OcrEngine,
        pages_for: Callable[[ClaimedJob], Iterable[PageSource]],
        policy: AttemptPolicy,
        settings: WorkerSettings,
    ) -> None:
        self._worker_id = worker_id
        self._uow_factory = uow_factory
        self._engine = engine
        self._pages_for = pages_for
        self._policy = policy
        self._settings = settings
        self._next_recovery = 0.0  # monotonic time; 0 means "at the first pass"

    def run(self, stop: threading.Event) -> None:
        """Work until ``stop`` is set. The current job is finished first."""
        logger.info("ocr_worker_started worker=%s", self._worker_id)
        while not stop.is_set():
            try:
                self.recover_if_due()
                found_job = self.run_once()
            except Exception as error:  # noqa: BLE001 - one failure must not end the worker
                # For example the database is down. An unfinished job keeps its
                # lease until it runs out, and is then recovered.
                logger.error("ocr_worker_error error=%s", type(error).__name__)
                found_job = False
            if not found_job:
                # Random spread, so many workers do not all ask at the same moment.
                stop.wait(self._settings.poll_seconds * random.uniform(0.5, 1.5))
        logger.info("ocr_worker_stopped worker=%s", self._worker_id)

    def recover_if_due(self) -> None:
        """Release jobs of dead workers, at most once per ``recovery_seconds``."""
        now = time.monotonic()
        if now < self._next_recovery:
            return
        with self._uow_factory() as uow:
            result = recover_expired(
                uow.session, limit=self._settings.recovery_batch, policy=self._policy
            )
        self._next_recovery = now + self._settings.recovery_seconds
        if result.requeued or result.failed:
            logger.warning("ocr_recovered requeued=%d failed=%d", result.requeued, result.failed)

    def run_once(self) -> bool:
        """Claim and process one job. ``False`` when no job was ready."""
        claimed_at = time.monotonic()  # before the claim, so never later than the real start
        with self._uow_factory() as uow:
            claimed = claim_next(
                uow.session,
                worker_id=self._worker_id,
                lease_seconds=self._settings.lease_seconds,
                max_per_account=self._settings.max_jobs_per_account,
            )
        if claimed is None:
            return False

        logger.info("ocr_job_claimed job=%s attempt=%d", claimed.job_id, claimed.attempt_number)
        with Heartbeat(
            claimed,
            claimed_at=claimed_at,
            uow_factory=self._uow_factory,
            settings=self._settings,
        ) as heartbeat:

            def checked_pages(job: ClaimedJob) -> Iterator[PageSource]:
                for page in self._pages_for(job):
                    heartbeat.check()
                    yield page

            try:
                job = process_claimed_job(
                    claimed,
                    pages_for=checked_pages,
                    engine=self._engine,
                    policy=self._policy,
                    uow_factory=self._uow_factory,
                )
            except ConflictingReplay:  # a kind of StaleAttempt, so it is caught first
                logger.error("ocr_job_conflicting_replay job=%s", claimed.job_id)
            except (StaleAttempt, AttemptAbandoned):
                # Another worker owns the job now. Our result is thrown away.
                logger.warning("ocr_job_abandoned job=%s", claimed.job_id)
            else:
                logger.info(
                    "ocr_job_recorded job=%s status=%s error=%s",
                    job.id,
                    job.status,
                    job.last_error_code,
                )
        return True
