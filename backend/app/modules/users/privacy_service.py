"""Settings > Privacy: export or delete the person's own data (DEC-33).

"Own" means documents that this person uploaded in the current workspace. Audit
entries are never deleted or exported here.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_workspace_audit
from app.modules.auth.context import SignedIn
from app.modules.auth.models import LoginEvent, UserSession
from app.modules.auth.service import require_reauth
from app.modules.documents.item_service import purge_documents
from app.modules.documents.models import Document
from app.modules.ocr.history import clear_own_history
from app.modules.ocr.models import OcrJob
from app.modules.users.account_service import load_preferences
from app.modules.users.models import User, UserProfile


class PrivacyService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def export(self, who: SignedIn) -> dict[str, Any]:
        """Facts about the person and a list of their documents, without file contents,
        passwords, keys or other people's data."""
        with self._uow_factory() as uow:
            session = uow.session
            user = session.get_one(User, who.user_id)
            profile = session.get(UserProfile, who.user_id)
            own = (Document.account_id == who.account_id, Document.owner_user_id == who.user_id)
            documents = session.scalars(select(Document).where(*own).order_by(Document.created_at)).all()
            jobs = session.scalars(
                select(OcrJob).join(Document, Document.id == OcrJob.document_id).where(*own)
                .order_by(OcrJob.created_at)
            ).all()
            sessions = session.scalars(
                select(UserSession).where(UserSession.user_id == who.user_id, UserSession.revoked_at.is_(None))
            ).all()
            logins = session.scalars(
                select(LoginEvent).where(LoginEvent.user_id == who.user_id).order_by(LoginEvent.at.desc())
            ).all()
            if who.account_id is not None:
                record_workspace_audit(
                    session, who, action="Create", target_type="User", target_id=who.user_id,
                    resource=who.email, details="Exported their own data",
                )
            return {
                "exported_at": datetime.now(timezone.utc),
                "format": "smartocr-personal-data/1",
                "note": "Your own data only. Passwords, API key secrets and other members' data are never exported.",
                "profile": {
                    "name": user.display_name,
                    "display_name": profile.preferred_name if profile else None,
                    "email": user.email,
                    "phone": profile.phone if profile else None,
                    "job_title": user.position,
                    "organization": profile.organization if profile else None,
                    "created_at": user.created_at,
                },
                "workspace_role": who.role,
                "platform_role": who.platform_role,
                "preferences": load_preferences(session, who.user_id),
                "sessions": [
                    {"device": s.device, "created_at": s.created_at, "last_active_at": s.last_active_at}
                    for s in sessions
                ],
                "login_history": [
                    {"at": e.at, "device": e.device, "success": e.success, "reason": e.reason} for e in logins
                ],
                "documents": [
                    {
                        "id": d.id, "name": d.name, "mime_type": d.mime_type, "size_bytes": d.size_bytes,
                        "folder_id": d.folder_id, "created_at": d.created_at, "trashed_at": d.trashed_at,
                    }
                    for d in documents
                ],
                "ocr_jobs": [
                    {
                        "id": j.id, "document_id": j.document_id, "status": j.status,
                        "created_at": j.created_at, "options": j.options,
                    }
                    for j in jobs
                ],
            }

    def clear_history(self, who: SignedIn, reauth: str | None) -> int:
        """Remove every finished OCR run of the person's documents, with its text."""
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            require_reauth(uow.session, who, reauth)
            removed = clear_own_history(uow.session, owner=who.user_id, account=account_id)
            self._audit(uow.session, who, "OCR Job", f"Cleared {removed} of their own OCR runs")
            return removed

    def delete_documents(self, who: SignedIn, reauth: str | None) -> int:
        scope = who.actor().scope()
        with self._uow_factory() as uow:
            require_reauth(uow.session, who, reauth)
            own = uow.session.scalars(
                select(Document).where(
                    Document.account_id == scope.account_id, Document.owner_user_id == who.user_id
                )
            ).all()
            purge_documents(uow.session, scope, own)
            self._audit(uow.session, who, "Document", f"Deleted {len(own)} of their own documents")
            return len(own)

    @staticmethod
    def _audit(session, who: SignedIn, target: str, details: str) -> None:
        record_workspace_audit(
            session, who, action="Delete", target_type=target, details=details, severity="warning"
        )
