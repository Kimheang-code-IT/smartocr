"""Unit tests for stored-object integrity verification (C01-I3/C06). No database."""

from __future__ import annotations

import hashlib
import io

import pytest

from app.shared.storage.integrity import (
    REASON_CHECKSUM_MISMATCH,
    REASON_LARGER_THAN_EXPECTED,
    REASON_MISSING,
    REASON_SIZE_MISMATCH,
    ObjectIntegrityError,
    read_object_bytes,
    verify_stored_object,
)
from app.shared.storage.memory import InMemoryStorage
from app.shared.storage.port import StorageUnavailableError

_KEY = "11111111-1111-1111-1111-111111111111/documents/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
_DATA = b"\x89PNG\r\n\x1a\nstored bytes"


class _TrackedStream(io.BytesIO):
    def __init__(self, data: bytes) -> None:
        super().__init__(data)
        self.was_closed = False

    def close(self) -> None:
        self.was_closed = True
        super().close()


class _TrackingStorage(InMemoryStorage):
    """In-memory store whose ``get`` returns a stream that records ``close()``."""

    def __init__(self) -> None:
        super().__init__()
        self.streams: list[_TrackedStream] = []

    def get(self, key: str) -> io.BytesIO:
        raw = super().get(key)
        stream = _TrackedStream(raw.read())
        self.streams.append(stream)
        return stream


def _store(data: bytes = _DATA) -> InMemoryStorage:
    storage = InMemoryStorage()
    storage.put(_KEY, io.BytesIO(data), content_type="image/png")
    return storage


def test_matching_object_returns_size_and_hash() -> None:
    result = verify_stored_object(
        _store(),
        _KEY,
        expected_size=len(_DATA),
        expected_sha256=hashlib.sha256(_DATA).hexdigest(),
    )
    assert result.size_bytes == len(_DATA)
    assert result.content_sha256 == hashlib.sha256(_DATA).hexdigest()


def test_checksum_mismatch_is_reported() -> None:
    with pytest.raises(ObjectIntegrityError) as excinfo:
        verify_stored_object(
            _store(), _KEY, expected_size=len(_DATA), expected_sha256="0" * 64
        )
    assert excinfo.value.reason == REASON_CHECKSUM_MISMATCH


def test_shorter_object_is_a_size_mismatch() -> None:
    with pytest.raises(ObjectIntegrityError) as excinfo:
        verify_stored_object(
            _store(), _KEY, expected_size=len(_DATA) + 5,
            expected_sha256=hashlib.sha256(_DATA).hexdigest(),
        )
    assert excinfo.value.reason == REASON_SIZE_MISMATCH


def test_longer_object_is_rejected_without_unbounded_reading() -> None:
    with pytest.raises(ObjectIntegrityError) as excinfo:
        verify_stored_object(
            _store(), _KEY, expected_size=len(_DATA) - 1,
            expected_sha256=hashlib.sha256(_DATA).hexdigest(),
        )
    assert excinfo.value.reason == REASON_LARGER_THAN_EXPECTED


def test_missing_object_is_reported() -> None:
    with pytest.raises(ObjectIntegrityError) as excinfo:
        verify_stored_object(
            InMemoryStorage(), _KEY, expected_size=1, expected_sha256="0" * 64
        )
    assert excinfo.value.reason == REASON_MISSING


def test_storage_outage_is_not_misreported_as_integrity_failure() -> None:
    storage = InMemoryStorage(failure_hook=lambda op: RuntimeError("down") if op == "get" else None)
    with pytest.raises(StorageUnavailableError):
        read_object_bytes(storage, _KEY, max_bytes=100)


def test_stream_is_closed_on_success_and_on_failure() -> None:
    success = _TrackingStorage()
    success.put(_KEY, io.BytesIO(_DATA), content_type="image/png")
    verify_stored_object(
        success, _KEY, expected_size=len(_DATA),
        expected_sha256=hashlib.sha256(_DATA).hexdigest(),
    )
    assert success.streams and all(s.was_closed for s in success.streams)

    failure = _TrackingStorage()
    failure.put(_KEY, io.BytesIO(_DATA), content_type="image/png")
    with pytest.raises(ObjectIntegrityError):
        verify_stored_object(failure, _KEY, expected_size=len(_DATA), expected_sha256="0" * 64)
    assert failure.streams and all(s.was_closed for s in failure.streams)


def test_read_object_bytes_validates_limit_and_closes() -> None:
    with pytest.raises(ValueError):
        read_object_bytes(_store(), _KEY, max_bytes=0)

    storage = _TrackingStorage()
    storage.put(_KEY, io.BytesIO(_DATA), content_type="image/png")
    assert read_object_bytes(storage, _KEY, max_bytes=len(_DATA)) == _DATA
    assert storage.streams[0].was_closed
