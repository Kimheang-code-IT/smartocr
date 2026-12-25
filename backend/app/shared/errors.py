"""Typed domain errors (B05 plan §3.2, slice B05-S1, PROVISIONAL).

Services raise these instead of returning ``None``/``False`` to mean failure
(A02 §5). The route layer, which is Kimheang's, maps them to HTTP. That is why
no status number appears here.

``code`` is an **internal** identifier. The API's wire error codes are not
decided (``F-A02-01``/``F-A02-02``, ``B-05`` open), so the route layer must not
assume these strings are the public contract.

Not in this slice: ``AuthenticationRequired`` and ``QuotaExceeded`` (route
layer / Kimheang's policy), media/size errors (``app.shared.intake`` has its
own), and any HTTP mapping.

Status: provisional, AI-drafted under ``DEC-20``; awaiting the student's
line-by-line review and Kimheang's contract review.
"""

from __future__ import annotations

from collections.abc import Mapping
from types import MappingProxyType
from typing import Any, ClassVar


class DomainError(Exception):
    """Base of every business-rule failure. Never raised directly.

    ``details`` holds structured context (for example a field name). It is
    copied on construction and exposed read-only, so neither the raiser nor a
    handler can change what the error reports after it is raised.
    """

    code: ClassVar[str] = ""

    def __init__(self, message: str, *, details: Mapping[str, Any] | None = None) -> None:
        if type(self) is DomainError:
            # The base class carries no meaning a handler could act on.
            raise TypeError("DomainError is abstract; raise a specific subclass")
        super().__init__(message)
        self.message = message
        self.details: Mapping[str, Any] = MappingProxyType(dict(details or {}))


class PermissionDenied(DomainError):
    """The actor is known, but their role or scopes do not allow the action."""

    code = "FORBIDDEN"


class ResourceNotFound(DomainError):
    """The resource does not exist **in the caller's account**.

    Used both when the row is absent and when it belongs to another account,
    so a caller cannot probe for other tenants' ids. The message names the
    resource type only and never contains an identifier.
    """

    code = "NOT_FOUND"

    def __init__(self, resource: str, *, details: Mapping[str, Any] | None = None) -> None:
        self.resource = resource
        super().__init__(f"{resource} not found", details=details)


class ValidationFailed(DomainError):
    """Input breaks a business rule. Field-level information goes in ``details``."""

    code = "VALIDATION_FAILED"


class Conflict(DomainError):
    """The action clashes with current state: duplicate name, folder cycle,
    stale ``expected_version`` or a repeated intent."""

    code = "CONFLICT"


# -- Added in B05-S6 (2026-12-15) for the upload service ------------------------
# These follow codes already drafted in A02 §5 (proposed, not approved). As for
# the classes above, ``code`` is internal; the route layer owns the wire codes.


class UnsupportedMediaType(DomainError):
    """The file's sniffed content type is not allowed by the intake policy."""

    code = "UNSUPPORTED_MEDIA_TYPE"


class PayloadTooLarge(DomainError):
    """The file exceeds a size limit of the intake policy."""

    code = "PAYLOAD_TOO_LARGE"


class StorageUnavailable(DomainError):
    """Private object storage failed. The message never contains a key or URL."""

    code = "STORAGE_UNAVAILABLE"


# -- Added with the HTTP API (DEC-33) --------------------------------------------


class AuthenticationRequired(DomainError):
    """Nobody is signed in, the sign-in failed, or the password must be typed again."""

    code = "UNAUTHORIZED"


class TooManyAttempts(DomainError):
    """The caller must wait before trying again."""

    code = "TOO_MANY_ATTEMPTS"
