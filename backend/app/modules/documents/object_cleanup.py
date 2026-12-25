"""Deletes stored files that a failed upload left behind (V2.0 C06.03/C06.06).

When an upload fails and the clean-up of its file fails too, the file stays in
storage with no document row. ``upload_service.py`` hands such a file over as an
``ObjectDeletionObligation``. This module keeps that promise in two steps:

* ``DeletionQueue.record`` writes it to ``object_deletions`` in its own
  transaction, so a crash does not forget it.
* ``DeletionQueue.run_once`` tries the waiting deletions again.

Rules:

1. **Storage is never called inside a database transaction** (AGENTS C2). Each
   row takes two short transactions with the storage call between them.
2. **An attempt is counted before the delete**, so a row that crashes the
   process still uses up its attempts and cannot loop forever.
3. **Repeating is safe.** Deleting a missing object succeeds, so a crash after
   the delete only means that it is done once more.
4. **A file that a document uses is never deleted.** If the connection broke
   during COMMIT, the document may exist although the upload reported a failure.
   Such a row stays in the table with ``last_error = still_referenced``.
5. ``run_once`` is not limited to one account, like the worker's claim. It is
   for a scheduled system job, never for a user request.

A row whose attempts are used up stays with ``deleted_at IS NULL`` for a person
to look at. How often to run this, and with which limits, is the caller's
decision. Not covered: files that nobody recorded (the crash window between
``put`` and commit) and the purge of trashed documents. Both need the retention
decision first (C06.02).

Status: AI-drafted under ``DEC-29`` (review item #6); the owner's line-by-line
review is pending.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.db.uow import UnitOfWork
from app.modules.documents.models import Document, ObjectDeletion
from app.shared.storage.keys import parse_object_key
from app.shared.storage.port import StorageError, StoragePort
from app.shared.storage.upload import ObjectDeletionObligation

logger = logging.getLogger(__name__)

_DELETIONS = ObjectDeletion.__table__
_DOCUMENTS = Document.__table__

ERROR_STILL_REFERENCED = "still_referenced"
ERROR_STORAGE = "storage_error"


@dataclass(frozen=True, slots=True)
class CleanupReport:
    """What one run did. ``failed`` rows are tried again until their limit."""

    deleted: int
    failed: int
    still_referenced: int


class DeletionQueue:
    def __init__(self, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def record(self, obligation: ObjectDeletionObligation) -> None:
        """Save the promise. Recording the same key again changes nothing."""
        account_id = parse_object_key(obligation.key).account_id
        with self._uow_factory() as uow:
            uow.session.execute(
                pg_insert(_DELETIONS)
                .values(
                    id=uuid.uuid4(),
                    account_id=account_id,
                    storage_key=obligation.key,
                    reason=obligation.reason,
                )
                .on_conflict_do_nothing(index_elements=[_DELETIONS.c.storage_key])
            )

    def run_once(
        self, storage: StoragePort, *, limit: int, max_attempts: int, min_age_seconds: float
    ) -> CleanupReport:
        """Try up to ``limit`` waiting deletions, each at most once.

        Rows younger than ``min_age_seconds`` wait, so a COMMIT that was still
        running when its upload gave up can finish first (``F-C04-01``).
        """
        if limit < 1 or max_attempts < 1 or min_age_seconds < 0:
            raise ValueError("limit and max_attempts must be >= 1, min_age_seconds >= 0")
        with self._uow_factory() as uow:
            waiting = uow.session.execute(
                select(_DELETIONS.c.id, _DELETIONS.c.storage_key, _DELETIONS.c.attempts)
                .where(
                    _DELETIONS.c.deleted_at.is_(None),
                    _DELETIONS.c.attempts < max_attempts,
                    _DELETIONS.c.created_at
                    <= func.now() - func.make_interval(0, 0, 0, 0, 0, 0, min_age_seconds),
                )
                # Fewest attempts first, so rows that keep failing cannot
                # block the newer ones.
                .order_by(_DELETIONS.c.attempts, _DELETIONS.c.created_at, _DELETIONS.c.id)
                .limit(limit)
            ).all()

        deleted = failed = still_referenced = 0
        for row in waiting:
            referenced = self._start(row.id, row.storage_key, row.attempts)
            if referenced is None:
                continue  # another run took this row first
            if referenced:
                still_referenced += 1
                logger.warning("object_cleanup_still_referenced deletion=%s", row.id)
                continue
            try:
                storage.delete(row.storage_key)
            except StorageError as error:
                failed += 1
                self._finish(row.id, error_code=ERROR_STORAGE)
                logger.warning(
                    "object_cleanup_failed deletion=%s attempt=%d error=%s",
                    row.id, row.attempts + 1, type(error).__name__,
                )
            else:
                deleted += 1
                self._finish(row.id, error_code=None)
        return CleanupReport(deleted, failed, still_referenced)

    def _start(self, deletion_id: uuid.UUID, key: str, seen_attempts: int) -> bool | None:
        """Count the attempt. ``None``: another run was faster. ``True``: a
        document uses this file, so it must not be deleted."""
        with self._uow_factory() as uow:
            referenced = uow.session.execute(
                select(select(_DOCUMENTS.c.id).where(_DOCUMENTS.c.storage_key == key).exists())
            ).scalar_one()
            taken = uow.session.execute(
                update(_DELETIONS)
                .where(
                    _DELETIONS.c.id == deletion_id,
                    _DELETIONS.c.deleted_at.is_(None),
                    # Two runs that saw the same row: only one still matches.
                    _DELETIONS.c.attempts == seen_attempts,
                )
                .values(
                    attempts=_DELETIONS.c.attempts + 1,
                    last_error=ERROR_STILL_REFERENCED if referenced else None,
                )
                .returning(_DELETIONS.c.id)
            ).one_or_none()
        return None if taken is None else referenced

    def _finish(self, deletion_id: uuid.UUID, *, error_code: str | None) -> None:
        values = {"last_error": error_code}
        if error_code is None:
            values["deleted_at"] = func.now()
        with self._uow_factory() as uow:
            uow.session.execute(
                update(_DELETIONS)
                .where(_DELETIONS.c.id == deletion_id, _DELETIONS.c.deleted_at.is_(None))
                .values(**values)
            )
