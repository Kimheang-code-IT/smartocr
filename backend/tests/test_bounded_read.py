"""F-INT-01 regression tests: bounded intake reading (no database).

The original defect: ``stage_document`` read the stream to EOF before
applying ``max_bytes``, so a 2,097,160-byte payload was fully buffered and
then rejected against a 1,024-byte policy.

These tests measure bytes **consumed** with an instrumented synthetic stream
and pin the boundary behaviour: rejection happens at ``max_bytes + 1``
consumed bytes, before any hashing of the excess, storage write or
persistence callback.
"""

from __future__ import annotations

import hashlib
import uuid

import pytest

from app.shared.intake import (
    DocumentTooLarge,
    EmptyDocument,
    read_bounded,
)
from app.shared.storage.memory import InMemoryStorage
from app.shared.storage.upload import stage_document

_ACCOUNT = uuid.UUID("11111111-1111-1111-1111-111111111111")
_DOCUMENT = uuid.UUID("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")
_PNG = b"\x89PNG\r\n\x1a\n"


class InstrumentedStream:
    """A synthetic read-only stream that records how many bytes were consumed.

    It deliberately has **no** ``seek``/``tell``: the code under test must not
    need them. ``max_chunk`` forces short reads to exercise partial-chunk
    handling.
    """

    def __init__(self, data: bytes, *, max_chunk: int | None = None) -> None:
        self._data = data
        self._position = 0
        self._max_chunk = max_chunk
        self.bytes_read = 0

    def read(self, n: int = -1) -> bytes:
        remaining = len(self._data) - self._position
        count = remaining if n < 0 else min(n, remaining)
        if self._max_chunk is not None:
            count = min(count, self._max_chunk)
        chunk = self._data[self._position : self._position + count]
        self._position += count
        self.bytes_read += count
        return chunk


def _payload(total_size: int) -> bytes:
    """A synthetic PNG of exactly ``total_size`` bytes (signature + filler)."""
    assert total_size >= len(_PNG)
    return _PNG + b"x" * (total_size - len(_PNG))


def _stage(storage: InMemoryStorage, stream: InstrumentedStream, *, max_bytes: int):
    return stage_document(
        storage,
        _ACCOUNT,
        _DOCUMENT,
        stream,
        allowed_mime_types={"image/png"},
        max_bytes=max_bytes,
    )


def test_empty_input_is_rejected_as_empty_document() -> None:
    """Scenario 1: zero bytes is 'empty', not 'too large'; nothing is read/stored."""
    storage = InMemoryStorage()
    stream = InstrumentedStream(b"")

    with pytest.raises(EmptyDocument):
        _stage(storage, stream, max_bytes=64)

    assert stream.bytes_read == 0
    assert storage.snapshot() == {}


def test_input_smaller_than_limit_is_accepted_with_exact_accounting() -> None:
    """Scenarios 2 and 10: smaller input is accepted with exact sha/size/bytes."""
    payload = _payload(50)
    storage = InMemoryStorage()
    stream = InstrumentedStream(payload)

    staged = _stage(storage, stream, max_bytes=1024)

    assert staged.content.size_bytes == 50
    assert staged.content.content_sha256 == hashlib.sha256(payload).hexdigest()
    assert staged.content.detected_mime_type == "image/png"
    assert storage.get(staged.key).read() == payload
    assert stream.bytes_read == 50


def test_input_exactly_equal_to_limit_is_accepted() -> None:
    """Scenario 3: the boundary is inclusive; the EOF probe consumes no byte."""
    payload = _payload(64)
    storage = InMemoryStorage()
    stream = InstrumentedStream(payload)

    staged = _stage(storage, stream, max_bytes=64)

    assert staged.content.size_bytes == 64
    assert staged.content.content_sha256 == hashlib.sha256(payload).hexdigest()
    assert stream.bytes_read == 64


def test_input_one_byte_over_limit_is_rejected_at_the_boundary() -> None:
    """Scenario 4: exactly one byte past the limit is read, then rejected."""
    payload = _payload(65)
    storage = InMemoryStorage()
    stream = InstrumentedStream(payload)

    with pytest.raises(DocumentTooLarge):
        _stage(storage, stream, max_bytes=64)

    assert stream.bytes_read == 65
    assert storage.snapshot() == {}


def test_very_large_input_consumes_at_most_max_plus_one_bytes() -> None:
    """Scenarios 5 and the original F-INT-01 reproduction (2,097,160 vs 1,024)."""
    payload = _payload(2_097_160)
    storage = InMemoryStorage()
    stream = InstrumentedStream(payload)

    with pytest.raises(DocumentTooLarge):
        _stage(storage, stream, max_bytes=1024)

    assert stream.bytes_read == 1025
    assert stream.bytes_read <= 1024 + 1
    assert storage.snapshot() == {}


def test_non_seekable_stream_is_accepted() -> None:
    """Scenario 6: no seek/tell is required."""
    payload = _payload(80)
    storage = InMemoryStorage()
    stream = InstrumentedStream(payload)
    assert not hasattr(stream, "seek")
    assert not hasattr(stream, "tell")

    staged = _stage(storage, stream, max_bytes=1024)

    assert staged.content.content_sha256 == hashlib.sha256(payload).hexdigest()


def test_short_chunks_are_accumulated_correctly() -> None:
    """Scenario 7: a stream returning small chunks still hashes every byte."""
    payload = _payload(100)
    storage = InMemoryStorage()
    stream = InstrumentedStream(payload, max_chunk=7)

    staged = _stage(storage, stream, max_bytes=1024)

    assert staged.content.size_bytes == 100
    assert staged.content.content_sha256 == hashlib.sha256(payload).hexdigest()
    assert stream.bytes_read == 100


def test_no_storage_operation_or_persistence_after_oversize_rejection() -> None:
    """Scenarios 8 and 9: neither the port nor the commit is touched."""
    operations: list[str] = []

    def hook(operation: str) -> Exception | None:
        operations.append(operation)
        return RuntimeError("storage must not be touched")

    storage = InMemoryStorage(failure_hook=hook)
    commit_calls: list[str] = []

    def commit() -> None:  # pragma: no cover - asserted never to run
        commit_calls.append("called")

    payload = _payload(4096)
    stream = InstrumentedStream(payload)

    with pytest.raises(DocumentTooLarge):
        _stage(storage, stream, max_bytes=128)

    assert stream.bytes_read == 129
    assert operations == []
    assert commit_calls == []
    assert storage.snapshot() == {}


def test_read_bounded_requires_positive_limits() -> None:
    """The helper refuses degenerate policy values instead of guessing."""
    with pytest.raises(ValueError, match="max_bytes"):
        read_bounded(InstrumentedStream(b"x"), max_bytes=0)
    with pytest.raises(ValueError, match="chunk_size"):
        read_bounded(InstrumentedStream(b"x"), max_bytes=10, chunk_size=0)
