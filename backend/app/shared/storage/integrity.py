"""Stored-object integrity verification (C01-I3 / C06, PROVISIONAL).

The upload path hashes the bytes it stores (``intake.inspect_stream``). This
module answers the later question: *are the bytes still there, unchanged and of
the expected size?* It is the primitive a reconciliation job (C06) needs, and
it also gives F-INT-03 a correct owner: the stream returned by
``StoragePort.get`` is always closed.

Mechanism only: no retention policy, no bucket naming, no scheduling. The
caller supplies the expected size/hash (from the database) and the read bound.

Status: provisional mechanism, AI-assisted under the owner's 2026-12-09
delegation; unreviewed; `B-05`/`B-11` open.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass

from app.shared.intake import DocumentTooLarge, read_bounded
from app.shared.storage.port import ObjectMissingError, StoragePort

#: Machine-readable reasons; never include object bytes or credentials.
REASON_MISSING = "missing"
REASON_LARGER_THAN_EXPECTED = "larger_than_expected"
REASON_SIZE_MISMATCH = "size_mismatch"
REASON_CHECKSUM_MISMATCH = "checksum_mismatch"


class ObjectIntegrityError(RuntimeError):
    """A stored object does not match the expected size/hash, or is absent."""

    def __init__(self, key: str, reason: str, detail: str = "") -> None:
        self.key = key
        self.reason = reason
        self.detail = detail
        message = f"object {key!r} failed integrity check: {reason}"
        if detail:
            message = f"{message} ({detail})"
        super().__init__(message)


@dataclass(frozen=True, slots=True)
class IntegrityResult:
    """What verification observed for a matching object."""

    key: str
    size_bytes: int
    content_sha256: str


def read_object_bytes(storage: StoragePort, key: str, *, max_bytes: int) -> bytes:
    """Read an object with a hard bound and always close the returned stream.

    ``max_bytes`` is the caller's expected maximum; an object that is larger is
    rejected as an integrity failure (not silently truncated). A missing object
    becomes :class:`ObjectIntegrityError`; a backend outage keeps its own
    :class:`~app.shared.storage.port.StorageUnavailableError` because it is an
    infrastructure problem, not a data-integrity one.
    """
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive")
    try:
        stream = storage.get(key)
    except ObjectMissingError as exc:
        raise ObjectIntegrityError(key, REASON_MISSING) from exc
    try:
        return read_bounded(stream, max_bytes=max_bytes)
    except DocumentTooLarge as exc:
        raise ObjectIntegrityError(key, REASON_LARGER_THAN_EXPECTED) from exc
    finally:
        stream.close()


def verify_stored_object(
    storage: StoragePort,
    key: str,
    *,
    expected_size: int,
    expected_sha256: str,
) -> IntegrityResult:
    """Check that the stored bytes match the recorded size and SHA-256.

    Reads at most ``expected_size`` bytes: an object longer than expected fails
    without buffering the whole thing. Returns a result on success; raises
    :class:`ObjectIntegrityError` otherwise.
    """
    if expected_size < 0:
        raise ValueError("expected_size must be >= 0")
    if not expected_sha256:
        raise ValueError("expected_sha256 must be non-empty")

    payload = read_object_bytes(storage, key, max_bytes=max(expected_size, 1))
    if len(payload) != expected_size:
        raise ObjectIntegrityError(
            key,
            REASON_SIZE_MISMATCH,
            f"expected {expected_size} bytes, found {len(payload)}",
        )
    actual = hashlib.sha256(payload).hexdigest()
    if actual != expected_sha256:
        raise ObjectIntegrityError(
            key, REASON_CHECKSUM_MISMATCH, "sha256 does not match the recorded value"
        )
    return IntegrityResult(key=key, size_bytes=len(payload), content_sha256=actual)
