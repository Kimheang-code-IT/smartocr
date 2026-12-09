"""Opaque object-key construction and validation (C03, PROVISIONAL).

Mechanism only — no approved policy lives in this module. The key format
implements C03.01–C03.05: tenant-namespaced, UUID-based, no user-supplied
filename, no traversal. It follows the IMPLEMENTED provisional schema draft,
where ``documents.storage_key`` must satisfy
``storage_key LIKE '{account_id}/%'`` (B03 revision ``0003``, CHECK
``storage_key_prefix``). A02 §8 sketches an ``accounts/{account_id}/...``
prefix instead; that mismatch is recorded as ``F-C02-01`` in the
implementation record and left for Kimheang's review — this module does not
resolve it silently.

Status: provisional mechanism code, AI-assisted under the owner's 2026-12-09
instruction (`DEC-14`); unreviewed; `B-04` (schema) and `B-05` (A02
contracts) remain open.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

#: The fixed path segment that marks document objects. A fixed vocabulary
#: (never user input) plus validated UUID segments is the traversal defence:
#: there is no position at which caller text can enter the key.
DOCUMENTS_SEGMENT = "documents"


class InvalidObjectKey(ValueError):
    """A key did not match the document-key format (reason in the message)."""


class ObjectKeyScopeError(ValueError):
    """The key is well-formed but names a different account than the caller.

    Defense in depth for F-INT-02: parsing proves the key's *shape*, not that
    the caller may touch it. Service/repository code must pass the authenticated
    account here before handing the key to storage. The message never repeats
    the other account's identifier.
    """


@dataclass(frozen=True, slots=True)
class ObjectKey:
    """The parsed parts of a valid document object key."""

    account_id: uuid.UUID
    document_id: uuid.UUID
    object_uuid: uuid.UUID


def build_document_key(
    account_id: uuid.UUID,
    document_id: uuid.UUID,
    *,
    object_uuid: uuid.UUID | None = None,
) -> str:
    """Return ``{account_id}/documents/{document_id}/{object_uuid}``.

    ``object_uuid`` defaults to a fresh UUID4 and exists as a parameter only
    so tests can be deterministic; callers must never derive it from user
    input (C03.02: the original filename never appears in the key). A retry
    after a rejected upload simply calls again — a new UUID collides with
    nothing, which is the collision/retry semantics of C03.05.
    """
    if not isinstance(account_id, uuid.UUID):
        raise TypeError("account_id must be a UUID")
    if not isinstance(document_id, uuid.UUID):
        raise TypeError("document_id must be a UUID")
    if object_uuid is None:
        object_uuid = uuid.uuid4()
    elif not isinstance(object_uuid, uuid.UUID):
        raise TypeError("object_uuid must be a UUID")
    return f"{account_id}/{DOCUMENTS_SEGMENT}/{document_id}/{object_uuid}"


def parse_object_key(key: str) -> ObjectKey:
    """Validate and split a document object key.

    Raises :class:`InvalidObjectKey` (a ``ValueError``) for: non-string or
    empty input; a leading or trailing slash; backslashes; control
    characters; whitespace; an empty, ``.`` or ``..`` segment; a wrong number
    of segments; a fixed segment that is not ``documents``; or an
    account/document/object segment that is not a canonical lowercase UUID
    string (C03.02/C03.03).
    """
    if not isinstance(key, str):
        raise InvalidObjectKey("key must be a string")
    if not key:
        raise InvalidObjectKey("key is empty")
    if key.startswith("/") or key.endswith("/"):
        raise InvalidObjectKey("key must not start or end with '/'")
    if "\\" in key:
        raise InvalidObjectKey("key must use '/' separators only (no backslashes)")
    if any(ord(char) < 0x20 or ord(char) == 0x7F for char in key):
        raise InvalidObjectKey("key contains control characters")
    if any(char.isspace() for char in key):
        raise InvalidObjectKey("key contains whitespace")
    segments = key.split("/")
    if any(segment in ("", ".", "..") for segment in segments):
        raise InvalidObjectKey("key contains an empty, '.' or '..' segment")
    if len(segments) != 4:
        raise InvalidObjectKey(
            "key must have exactly 4 segments: "
            f"account_id/{DOCUMENTS_SEGMENT}/document_id/object_uuid"
        )
    if segments[1] != DOCUMENTS_SEGMENT:
        raise InvalidObjectKey(f"the second segment must be '{DOCUMENTS_SEGMENT}'")
    parsed: list[uuid.UUID] = []
    for segment in (segments[0], segments[2], segments[3]):
        try:
            value = uuid.UUID(segment)
        except ValueError as exc:
            raise InvalidObjectKey(f"key contains a non-UUID identifier: {exc}") from exc
        # uuid.UUID accepts braces, "urn:uuid:" and uppercase input; the
        # canonical lowercase form is what the database CHECK compares, so
        # only that form is a valid key segment.
        if segment != str(value):
            raise InvalidObjectKey("identifiers must be canonical lowercase UUID strings")
        parsed.append(value)
    return ObjectKey(account_id=parsed[0], document_id=parsed[1], object_uuid=parsed[2])


def require_object_key_scope(key: str, account_id: uuid.UUID) -> ObjectKey:
    """Parse ``key`` and require that it belongs to ``account_id``.

    This is the caller-scope check F-INT-02 identified as missing at the
    storage boundary. It does not replace repository-level tenant filtering;
    it stops a well-formed key for another account from being used by mistake.
    """
    if not isinstance(account_id, uuid.UUID):
        raise TypeError("account_id must be a UUID")
    parsed = parse_object_key(key)
    if parsed.account_id != account_id:
        raise ObjectKeyScopeError("object key does not belong to the calling account")
    return parsed
