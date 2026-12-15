"""Test helper: give a user an active membership in an account (synthetic data).

Added for review finding R2 (2026-12-15): repositories now require a
document/folder owner to be an ACTIVE member of the scoped account. The role
is a throwaway account-scoped test role; it says nothing about the role
vocabulary (Q14), which is Kimheang's.
"""

from __future__ import annotations

from app.modules.users.models import Membership, Role


def make_member(session, account_id, user_id, *, status: str = "active") -> None:
    role = Role(account_id=account_id, key=f"test-role-{user_id.hex[:8]}", name="Test role")
    session.add(role)
    session.flush()
    session.add(Membership(user_id=user_id, account_id=account_id, role_id=role.id, status=status))
    session.flush()
