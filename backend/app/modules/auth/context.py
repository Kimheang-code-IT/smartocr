"""Who is signed in, and details of the current request (DEC-33)."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime

from app.shared.context import ActorContext
from app.shared.errors import PermissionDenied


@dataclass(frozen=True, slots=True)
class RequestInfo:
    request_id: str
    ip: str | None
    device: str


@dataclass(frozen=True, slots=True)
class SignedIn:
    """The person behind a session cookie, read from the database on every request,
    so a changed role or a suspension takes effect at once."""

    session_id: uuid.UUID
    signed_in_at: datetime
    user_id: uuid.UUID
    name: str
    email: str
    position: str | None
    platform_role: str | None
    #: The workspace this person works in; ``None`` when they have no active membership.
    account_id: uuid.UUID | None
    account_name: str | None
    role: str | None
    request: RequestInfo

    def actor(self) -> ActorContext:
        """The context that the workspace services expect."""
        if self.account_id is None or self.role is None:
            raise PermissionDenied(
                "You don't have access to a workspace.", details={"reason": "no_workspace"}
            )
        return ActorContext(
            account_id=self.account_id,
            user_id=self.user_id,
            role=self.role,
            auth_method="oidc_session",
            scopes=frozenset(),
            request_id=self.request.request_id,
            api_key_id=None,
        )


def device_label(user_agent: str | None) -> str:
    """"Chrome on macOS" from a User-Agent header. Only a label for the user."""
    text = user_agent or ""
    browser = next(
        (name for mark, name in (("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"),
                                 ("Chrome/", "Chrome"), ("Safari/", "Safari")) if mark in text),
        "Unknown browser",
    )
    system = next(
        (name for mark, name in (("Windows", "Windows"), ("iPhone", "iPhone"), ("iPad", "iPad"),
                                 ("Android", "Android"), ("Mac OS X", "macOS"), ("Linux", "Linux"))
         if mark in text),
        "unknown device",
    )
    return f"{browser} on {system}"
