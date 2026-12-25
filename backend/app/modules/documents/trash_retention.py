"""Empties the trash after the number of days in the owner's settings (DEC-34).

This deletes documents for good, so the worker calls it only when
``OCR_WORKER_EMPTY_TRASH=true``. The team's decision OD-08 is still open and
recommends emptying by hand only.

* ``trashDays`` of the document's owner decides. A person who never changed it has
  the default that the settings page shows.
* A document goes the same way as with "Delete forever": the row is deleted, its
  file is put on the deletion list, and the audit log gets an entry.
* A trashed folder goes when it is empty. Folders inside folders therefore need
  one round for each level.
"""

from __future__ import annotations

import uuid
from itertools import groupby

from sqlalchemy import TextClause, bindparam, text
from sqlalchemy.orm import Session

from app.modules.audit.recorder import record_audit
from app.modules.documents.item_service import purge_documents
from app.modules.documents.models import Document
from app.modules.users.preferences import default_preferences
from app.shared.context import Scope

_DAYS = "coalesce((p.data -> 'privacy' ->> 'trashDays')::int, :default_days)"


def _expired(table: str, extra: str) -> TextClause:
    # SKIP LOCKED: a document that somebody is restoring now is left alone, and
    # two workers never take the same one.
    return text(
        f"""
        SELECT i.id, i.account_id, i.name, {_DAYS} AS days
        FROM {table} i LEFT JOIN user_preferences p ON p.user_id = i.owner_user_id
        WHERE i.trashed_at < now() - make_interval(days => {_DAYS}) AND {extra}
        ORDER BY i.account_id, i.id LIMIT :batch
        FOR UPDATE OF i SKIP LOCKED
        """
    )


_DOCUMENTS = _expired(
    "documents",
    "NOT EXISTS (SELECT 1 FROM ocr_jobs j WHERE j.document_id = i.id AND j.status IN ('queued', 'processing'))",
)
_FOLDERS = _expired(
    "folders",
    "NOT EXISTS (SELECT 1 FROM documents d WHERE d.folder_id = i.id)"
    " AND NOT EXISTS (SELECT 1 FROM folders c WHERE c.parent_id = i.id)",
)
_DELETE_FOLDERS = text("DELETE FROM folders WHERE account_id = :account AND id IN :ids").bindparams(
    bindparam("ids", expanding=True)
)


def empty_expired_trash(session: Session, *, batch: int) -> int:
    """Delete up to ``batch`` documents and ``batch`` folders. Returns how many went."""
    values = {"default_days": default_preferences()["privacy"]["trashDays"], "batch": batch}
    request_id = f"trash-{uuid.uuid4()}"
    removed = 0
    for statement, kind in ((_DOCUMENTS, "Document"), (_FOLDERS, "Folder")):
        rows = session.execute(statement, values).all()
        for account_id, group in groupby(rows, key=lambda row: row.account_id):
            items = list(group)
            ids = [item.id for item in items]
            if kind == "Document":
                documents = session.query(Document).filter(Document.account_id == account_id, Document.id.in_(ids))
                purge_documents(session, Scope(account_id=account_id), documents.all())
            else:
                session.execute(_DELETE_FOLDERS, {"account": account_id, "ids": ids})
            for item in items:
                record_audit(
                    session, actor_user_id=None, account_id=account_id, request_id=request_id,
                    action="Delete", target_type=kind, target_id=item.id, resource=item.name,
                    details=f"{item.name} deleted permanently after {item.days} days in the trash",
                    severity="warning",
                )
        removed += len(rows)
    return removed
