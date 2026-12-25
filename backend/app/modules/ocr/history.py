"""Removes old OCR runs, because people asked for it in their settings (DEC-33).

The settings of the document's owner decide:

* ``ocrHistoryDays`` (0 = keep): finished runs older than this go, as the settings
  page says. A document whose last result goes is "not processed" again.
* ``saveHistory`` off: only runs that a newer completed run has replaced go, so the
  document keeps its text.

``trashDays`` is **not** applied. Deleting documents automatically is not decided
(open decision OD-08, recommended "manual empty only"), so nothing empties the trash.
"""

from __future__ import annotations

import uuid

from sqlalchemy import TextClause, text
from sqlalchemy.orm import Session

_BY_SETTINGS = text(
    """
    DELETE FROM ocr_jobs old
    USING documents d, user_preferences p
    WHERE d.id = old.document_id AND p.user_id = d.owner_user_id
      AND old.status IN ('completed', 'failed')
      AND (
          ((p.data -> 'privacy' ->> 'ocrHistoryDays')::int > 0
           AND old.finished_at < now() - make_interval(days => (p.data -> 'privacy' ->> 'ocrHistoryDays')::int))
          OR (p.data -> 'documents' ->> 'saveHistory' = 'false' AND EXISTS (
              SELECT 1 FROM ocr_jobs newer
              WHERE newer.document_id = old.document_id AND newer.status = 'completed'
                AND (newer.created_at, newer.id) > (old.created_at, old.id)))
      )
    RETURNING old.document_id
    """
)

_OF_PERSON = text(
    """
    DELETE FROM ocr_jobs old
    USING documents d
    WHERE d.id = old.document_id AND d.owner_user_id = :owner AND d.account_id = :account
      AND old.status IN ('completed', 'failed')
    RETURNING old.document_id
    """
)

#: Without a result there is nothing left to review.
_RESET_REVIEW = text(
    """
    UPDATE documents d SET review_state = 'not_required', version = version + 1, updated_at = now()
    WHERE d.id = ANY(:ids) AND d.review_state <> 'not_required'
      AND NOT EXISTS (SELECT 1 FROM ocr_jobs j WHERE j.document_id = d.id AND j.status = 'completed')
    """
)


def remove_expired_runs(session: Session) -> int:
    """For the worker: apply everybody's settings. Returns the number of removed runs."""
    return _remove(session, _BY_SETTINGS)


def clear_own_history(session: Session, *, owner: uuid.UUID, account: uuid.UUID) -> int:
    """For "Clear my OCR history": every finished run of the person's own documents."""
    return _remove(session, _OF_PERSON, owner=owner, account=account)


def _remove(session: Session, statement: TextClause, **values: uuid.UUID) -> int:
    documents = session.scalars(statement, values).all()
    if documents:
        session.execute(_RESET_REVIEW, {"ids": list(set(documents))})
    return len(documents)
