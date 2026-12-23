"""Unit tests for the C04 staged-upload/compensation mechanism (T-C04-01…08).

Fake-based contract checks with synthetic data — the activity the V2.0
dependency map allows while the C04 saga gates hold. The injected ``commit``
callable stands in for the future B05 service transaction. Run WITHOUT a
database (unit suite).
"""

from __future__ import annotations

import hashlib
import io
import uuid

import pytest

from app.shared.intake import UnsupportedContentType
from app.shared.storage.keys import parse_object_key
from app.shared.storage.memory import InMemoryStorage
from app.shared.storage.port import StorageUnavailableError
from app.shared.storage.upload import (
    REASON_COMMIT_FAILED_DELETE_FAILED,
    CompensationFailedError,
    commit_staged_object,
    stage_document,
)

_ACCOUNT = uuid.UUID("11111111-1111-1111-1111-111111111111")
_DOCUMENT = uuid.UUID("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")
_PAYLOAD = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n" + b"synthetic upload-saga payload " * 12
_POLICY = {"allowed_mime_types": {"application/pdf"}, "max_bytes": 10_000}


def _stage(storage: InMemoryStorage, payload: bytes = _PAYLOAD) -> object:
    return stage_document(
        storage,
        _ACCOUNT,
        _DOCUMENT,
        io.BytesIO(payload),
        **_POLICY,
    )


def test_invalid_content_is_rejected_before_any_storage_write() -> None:
    """T-C04-01: validation precedes the put; nothing is stored on rejection."""
    storage = InMemoryStorage()

    with pytest.raises(UnsupportedContentType):
        stage_document(
            storage, _ACCOUNT, _DOCUMENT, io.BytesIO(b"plain text, no signature"), **_POLICY
        )
    with pytest.raises(UnsupportedContentType):
        # A well-formed PNG is still rejected by the caller-supplied allow-list.
        stage_document(
            storage,
            _ACCOUNT,
            _DOCUMENT,
            io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64),
            **_POLICY,
        )

    assert storage.snapshot() == {}


def test_staged_object_roundtrips_with_intake_metadata() -> None:
    """T-C04-02: bytes, sha, size and key are exactly what was inspected."""
    storage = InMemoryStorage()
    staged = _stage(storage)

    assert storage.get(staged.key).read() == _PAYLOAD
    assert staged.content.size_bytes == len(_PAYLOAD)
    assert staged.content.content_sha256 == hashlib.sha256(_PAYLOAD).hexdigest()
    assert staged.content.detected_mime_type == "application/pdf"

    parsed = parse_object_key(staged.key)
    assert parsed.account_id == _ACCOUNT
    assert parsed.document_id == _DOCUMENT

    meta = storage.head(staged.key)
    assert meta is not None
    assert meta.content_type == "application/pdf"
    assert meta.size_bytes == len(_PAYLOAD)


def test_commit_success_returns_result_and_keeps_the_object() -> None:
    """T-C04-03: the injected commit's result passes through untouched."""
    storage = InMemoryStorage()
    staged = _stage(storage)

    calls: list[str] = []

    def commit() -> str:
        calls.append(staged.key)
        return "committed"

    assert commit_staged_object(storage, staged.key, commit) == "committed"
    assert calls == [staged.key]
    assert storage.head(staged.key) is not None


def test_commit_failure_compensates_and_reraises_original_error() -> None:
    """T-C04-04: DB failure → object deleted; the original error is unmasked."""
    storage = InMemoryStorage()
    staged = _stage(storage)

    def commit() -> None:
        raise ValueError("db write failed")

    with pytest.raises(ValueError, match="db write failed"):
        commit_staged_object(storage, staged.key, commit)

    assert storage.snapshot() == {}
    assert storage.head(staged.key) is None


def test_failed_compensation_raises_obligation_and_keeps_orphan() -> None:
    """T-C04-05: commit failed AND delete failed → obligation value; orphan stays."""
    storage = InMemoryStorage(
        failure_hook=lambda op: RuntimeError("provider outage") if op == "delete" else None
    )
    staged = _stage(storage)

    def commit() -> None:
        raise ValueError("db down")

    with pytest.raises(CompensationFailedError) as excinfo:
        commit_staged_object(storage, staged.key, commit)

    error = excinfo.value
    assert error.obligation.key == staged.key
    assert error.obligation.reason == REASON_COMMIT_FAILED_DELETE_FAILED
    assert isinstance(error.commit_error, ValueError)
    assert isinstance(error.delete_error, RuntimeError)
    assert staged.key in storage.snapshot()  # the orphan the obligation describes


def test_storage_failure_during_staging_stores_nothing() -> None:
    """T-C04-06: a failed put never reaches the commit boundary."""
    storage = InMemoryStorage(failure_hook=lambda op: RuntimeError("put outage") if op == "put" else None)

    with pytest.raises(StorageUnavailableError):
        _stage(storage)

    assert storage.snapshot() == {}


def test_policy_arguments_are_required() -> None:
    """T-C04-07: no hidden defaults — the policy must be supplied (A02 Q3 open)."""
    storage = InMemoryStorage()

    with pytest.raises(TypeError):
        stage_document(storage, _ACCOUNT, _DOCUMENT, io.BytesIO(_PAYLOAD))  # type: ignore[misc]


def test_restaging_never_overwrites_another_object() -> None:
    """T-C04-08: two stagings produce distinct keys; both objects exist (C04.06)."""
    storage = InMemoryStorage()
    first = _stage(storage)
    second = _stage(storage)

    assert first.key != second.key
    assert first.key.rsplit("/", 1)[0] == second.key.rsplit("/", 1)[0]
    assert set(storage.snapshot()) == {first.key, second.key}
    assert storage.get(first.key).read() == _PAYLOAD
    assert storage.get(second.key).read() == _PAYLOAD
