"""Which workspace role may do what (DEC-33, for Kimheang's review).

It fills the ``Authorizer`` port with the frontend's role matrix, which lives in
``roles.py``. An action without an entry below is refused.
"""

from __future__ import annotations

from typing import Any

from app.modules.users.roles import ROLE_TEMPLATES
from app.shared.context import ActorContext
from app.shared.errors import PermissionDenied

#: service action -> (resource, permission) in ``ROLE_TEMPLATES``
_NEEDED: dict[str, tuple[str, str]] = {
    "documents.list": ("Document", "view"),
    "documents.get": ("Document", "view"),
    "documents.upload": ("Document", "create"),
    "documents.copy": ("Document", "create"),
    "documents.edit": ("Document", "edit"),
    # The approved matrix gives trash, restore and delete to owners only.
    "documents.trash": ("Document", "archive"),
    "documents.restore": ("Document", "archive"),
    "documents.purge": ("Document", "delete"),
    "documents.createFolder": ("Folder", "create"),
    "ocr.read": ("OCR Job", "view"),
    "ocr.start": ("OCR Job", "create"),
    "reports.view": ("Document", "view"),
    "keys.view": ("API Key", "view"),
    "keys.manage": ("API Key", "create"),
}


class RoleAuthorizer:
    def authorize(self, actor: ActorContext, action: str, *, resource: Any = None) -> None:
        needed = _NEEDED.get(action)
        role = ROLE_TEMPLATES.get(actor.role)
        if needed is None or role is None or needed[1] not in role[2].get(needed[0], ()):
            raise PermissionDenied("Your workspace role does not allow this.")
