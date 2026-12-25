"""Removes old OCR runs for people who asked for that in their settings (DEC-33).

Two settings of the document's owner are used: ``ocrHistoryDays`` (0 = keep) and
``saveHistory`` (off = keep only the newest run). Only a finished run that a newer
completed run has replaced can go, so a document never loses its current text,
its status or its corrections.

``trashDays`` is not used: deleting documents automatically is not decided yet
(open decision OD-08, "manual empty only"), so the trash is emptied by hand.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

#: With ``:owner`` it clears that person's documents, without it it applies the settings.
_DELETE = text(
    """
    DELETE FROM ocr_jobs old
    USING documents d
    LEFT JOIN user_preferences p ON p.user_id = d.owner_user_id
    WHERE d.id = old.document_id
      AND old.status IN ('completed', 'failed')
      AND EXISTS (
          SELECT 1 FROM ocr_jobs newer
          WHERE newer.document_id = old.document_id AND newer.status = 'completed'
            AND (newer.created_at, newer.id) > (old.created_at, old.id)
      )
      AND (
          (CAST(:owner AS uuid) IS NOT NULL AND d.owner_user_id = :owner AND d.account_id = :account)
          OR (CAST(:owner AS uuid) IS NULL AND (
              p.data -> 'documents' ->> 'saveHistory' = 'false'
              OR (
                  (p.data -> 'privacy' ->> 'ocrHistoryDays')::int > 0
                  AND old.finished_at
                      < now() - make_interval(days => (p.data -> 'privacy' ->> 'ocrHistoryDays')::int)
              )
          ))
      )
    """
)


def remove_expired_runs(session: Session) -> int:
    """For the worker: apply everybody's settings. Returns the number of removed runs."""
    return _run(session, owner=None, account=None)


def clear_own_history(session: Session, *, owner: Any, account: Any) -> int:
    """For "Clear OCR history": every replaced run of the user's own documents."""
    return _run(session, owner=owner, account=account)


def _run(session: Session, **values: Any) -> int:
    return session.execute(_DELETE, values).rowcount
