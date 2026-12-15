"""Membership check used by other modules' repositories (review finding R2, PROVISIONAL).

An authenticated user id does not prove membership of the account a write
targets. Before a document or folder is created with an owner, the owner must
be an **active** member of the scoped account. The check runs in the caller's
transaction under ``FOR SHARE``, so a concurrent disable or removal of that
membership waits until the write commits and cannot slip in between.

This reads the ``memberships`` table only; who authors the identity models is
still ``R-08`` and the role vocabulary is Kimheang's (Q14). The refusal is
``PermissionDenied`` because the owner is the verified actor: an actor without
an active membership may not act in that account.

Status: AI-drafted under ``DEC-23``; student review and Kimheang's review pending.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.users.models import Membership
from app.shared.context import Scope
from app.shared.errors import PermissionDenied

_MEMBERSHIPS = Membership.__table__


def require_active_member(session: Session, scope: Scope, user_id: uuid.UUID) -> None:
    found = session.execute(
        select(_MEMBERSHIPS.c.user_id)
        .where(
            _MEMBERSHIPS.c.user_id == user_id,
            _MEMBERSHIPS.c.account_id == scope.account_id,
            _MEMBERSHIPS.c.status == "active",
        )
        .with_for_update(read=True)
    ).one_or_none()
    if found is None:
        raise PermissionDenied(
            "the owner is not an active member of this account",
            details={"field": "owner_user_id", "reason": "not_an_active_member"},
        )
