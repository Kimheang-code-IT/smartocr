"""Writing and reading the audit trail (DEC-33).

``record_audit`` runs in the caller's unit of work, so a change and its audit
entry are saved together or not at all. Never pass a password, a key secret or
document text in ``details`` or ``changes``.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.audit.models import AuditEvent
from app.modules.auth.context import SignedIn
from app.modules.users.models import User
from app.shared.pagination import Page, PageRequest


def change(field: str, before: str | None = None, after: str | None = None) -> dict[str, str | None]:
    """One changed field, in the shape the audit screen shows."""
    return {"field": field, "from": before, "to": after}


def record_audit(
    session: Session,
    *,
    actor_user_id: uuid.UUID | None,
    request_id: str,
    action: str,
    target_type: str,
    details: str,
    account_id: uuid.UUID | None = None,
    scope: str = "workspace",
    target_id: uuid.UUID | None = None,
    resource: str | None = None,
    severity: str = "info",
    changes: Sequence[dict[str, str | None]] | None = None,
    activity_type: str | None = None,
    ip: str | None = None,
) -> None:
    # Copy the name and email: the entry must stay readable after the account
    # is renamed or deleted.
    actor = session.get(User, actor_user_id) if actor_user_id is not None else None
    session.add(
        AuditEvent(
            scope=scope,
            account_id=account_id,
            actor_user_id=actor_user_id,
            actor_email=actor.email if actor else None,
            actor_name=actor.display_name if actor else None,
            action=action,
            target_type=target_type,
            target_id=target_id,
            resource=resource,
            details=details,
            severity=severity,
            changes=list(changes) if changes else None,
            activity_type=activity_type,
            ip=ip,
            request_id=request_id,
        )
    )
    session.flush()


def record_workspace_audit(session: Session, who: SignedIn, **entry: Any) -> None:
    """An entry about the signed-in person's own workspace."""
    record_audit(
        session, actor_user_id=who.user_id, account_id=who.account_id,
        request_id=who.request.request_id, ip=who.request.ip, **entry,
    )


def list_audit(
    session: Session,
    page: PageRequest,
    *,
    scope: str | None = None,
    account_id: uuid.UUID | None = None,
    action: str | None = None,
) -> Page[AuditEvent]:
    """Newest first. A workspace caller must pass its own ``account_id``."""
    conditions = []
    if scope is not None:
        conditions.append(AuditEvent.scope == scope)
    if account_id is not None:
        conditions.append(AuditEvent.account_id == account_id)
    if action is not None:
        conditions.append(AuditEvent.action == action)
    total = session.scalar(select(func.count()).select_from(AuditEvent).where(*conditions)) or 0
    rows = session.scalars(
        select(AuditEvent)
        .where(*conditions)
        .order_by(AuditEvent.at.desc(), AuditEvent.id)
        .limit(page.page_size)
        .offset(page.offset)
    ).all()
    return Page.of(rows, request=page, total=total)
