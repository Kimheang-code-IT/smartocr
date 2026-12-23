"""Actor and tenant context (B05 plan §3.1, slice B05-S1, PROVISIONAL).

``ActorContext`` says who is calling and for which account. The route layer
(Kimheang's) builds it **only** from verified credentials; every service
method takes one, with no default (AC-B05-01).

``Scope`` is the narrow piece a repository receives. Repositories never take a
bare ``account_id`` argument (AC-B05-02): a separate type makes "forgot to
scope this query" a type error instead of a silent cross-tenant read.

Deliberately not decided here: the role vocabulary (A02 Q14 / D1) and the
scope vocabulary. Any non-blank role and any string scope is accepted, and
permission checks belong to the services.

Status: provisional, AI-drafted under ``DEC-20``; awaiting the student's
line-by-line review and Kimheang's contract review (``B-05``).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

AuthMethod = Literal["oidc_session", "api_key"]
_AUTH_METHODS: frozenset[str] = frozenset({"oidc_session", "api_key"})


class ContextError(ValueError):
    """A context was built with invalid values.

    This is a programming error in whoever built the context, not a business
    outcome, so it is deliberately **not** a ``DomainError``. It must surface
    as a server error and never as a 4xx shown to the user.
    """


def _require_uuid(name: str, value: Any) -> None:
    # A UUID-shaped string is rejected on purpose: parsing belongs to the
    # boundary that received the text, not to the context.
    if not isinstance(value, UUID):
        raise ContextError(f"{name} must be a uuid.UUID, got {type(value).__name__}")


@dataclass(frozen=True, slots=True)
class Scope:
    """The tenant boundary a repository query is restricted to."""

    account_id: UUID

    def __post_init__(self) -> None:
        _require_uuid("account_id", self.account_id)


@dataclass(frozen=True, slots=True)
class ActorContext:
    """The verified caller of a service method. Immutable; no field has a default."""

    account_id: UUID
    user_id: UUID | None  # None only for API-key calls
    role: str  # vocabulary open (Q14/D1)
    auth_method: AuthMethod
    scopes: frozenset[str]
    request_id: str  # for logs and error envelopes; never an authorization input
    api_key_id: UUID | None  # set only for API-key calls

    def __post_init__(self) -> None:
        _require_uuid("account_id", self.account_id)

        if self.auth_method not in _AUTH_METHODS:
            raise ContextError(f"unknown auth_method {self.auth_method!r}")
        if self.auth_method == "oidc_session":
            _require_uuid("user_id", self.user_id)
            if self.api_key_id is not None:
                raise ContextError("an oidc_session actor must not carry an api_key_id")
        else:  # api_key
            _require_uuid("api_key_id", self.api_key_id)
            if self.user_id is not None:
                raise ContextError("an api_key actor must not carry a user_id")

        if not isinstance(self.role, str) or not self.role.strip():
            raise ContextError("role must be a non-blank string")
        if not isinstance(self.scopes, frozenset) or not all(
            isinstance(item, str) for item in self.scopes
        ):
            raise ContextError("scopes must be a frozenset of strings")
        if not isinstance(self.request_id, str) or not self.request_id:
            raise ContextError("request_id must be a non-empty string")

    def scope(self) -> Scope:
        """The tenant scope for this actor's repository calls."""
        return Scope(account_id=self.account_id)
