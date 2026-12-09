"""Private object-storage port (C02, PROVISIONAL).

This is the internal boundary proposed in A02 §8: ``put``/``get``/``head``/
``delete`` over opaque, validated keys in a private bucket. Only the
interface lives here — the concrete R2 adapter stays blocked until
credentials and the reviewed storage contract exist (``B-11``, ``B-05``).

Deliberately NOT in this port:

- ``presign_get`` — short-lived object access is an unanswered contract
  question (A02 Q12) and no route may use it yet;
- staging keys for the upload saga (C04) — the staging prefix is A02 Q4
  and no shape is approved.

The exceptions below are storage-internal. The shared domain-error registry
(A02 §5 / B05 §3.2, e.g. ``STORAGE_UNAVAILABLE``) is intentionally NOT
created here because B05 implementation waits on Kimheang's review
(``B-05``); these classes are provisional and will be reconciled into that
registry when it exists.

Status: provisional mechanism code, AI-assisted under `DEC-14`; unreviewed.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import BinaryIO, Protocol, runtime_checkable


@dataclass(frozen=True, slots=True)
class ObjectMeta:
    """The ``head`` result: existence plus the metadata stored with the object."""

    key: str
    size_bytes: int
    content_type: str
    etag: str | None = None


@dataclass(frozen=True, slots=True)
class StoredObject:
    """The ``put`` result."""

    key: str
    size_bytes: int
    content_type: str


class StorageError(RuntimeError):
    """Base class for storage failures. Messages must never contain credentials."""


class ObjectMissingError(StorageError):
    """``get`` was called with a key that does not exist in the store."""


class StorageUnavailableError(StorageError):
    """The backing store failed (I/O, credentials, availability)."""


@runtime_checkable
class StoragePort(Protocol):
    """The internal object-storage contract (C02.01).

    Implementations must be private-bucket only: no ACL widening, no public
    URL, and no key that escapes the validated format (C03). Failures raise
    :class:`StorageUnavailableError`; they are never signalled through
    return values.
    """

    def put(
        self,
        key: str,
        stream: BinaryIO,
        *,
        content_type: str,
        content_length: int | None = None,
    ) -> StoredObject:
        """Store the stream's bytes under ``key``.

        ``content_length`` is the caller's byte count when known; ``None``
        means unknown and the implementation must count while streaming. A
        known count that does not match the actual bytes is a caller bug and
        must be reported, not silently truncated or padded.
        """
        ...

    def get(self, key: str) -> BinaryIO:
        """Return a readable stream of the stored bytes.

        Raises :class:`ObjectMissingError` when the key does not exist; each
        call returns an independent stream (no shared cursor).
        """
        ...

    def head(self, key: str) -> ObjectMeta | None:
        """Return the object's metadata, or ``None`` when it does not exist."""
        ...

    def delete(self, key: str) -> bool:
        """Remove the object; idempotent (A02 §8: "missing object is success").

        Returns ``True`` when an object was removed and ``False`` when
        nothing existed — **both are success**. The bool answers "was there
        something to delete?", never "did it work?"; failure raises
        :class:`StorageUnavailableError`. This reading of the proposed
        contract is recorded as ``F-C02-02`` for review because orphan
        reconciliation (C06) depends on it.
        """
        ...
