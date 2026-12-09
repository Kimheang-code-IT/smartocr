"""Unit tests for the C02 storage port via the in-memory fake (T-C02-01…06).

Fake-based contract checks with synthetic data — the activity the V2.0
dependency map allows while the real adapter is blocked. They pin the
semantics the upload saga (C04) and orphan reconciliation (C06) will rely
on. Run WITHOUT a database (unit suite).
"""

from __future__ import annotations

import io
import uuid

import pytest

from app.shared.storage.memory import InMemoryStorage
from app.shared.storage.port import (
    ObjectMissingError,
    StoragePort,
    StorageUnavailableError,
)

_KEY = f"{uuid.UUID(int=1)}/documents/{uuid.UUID(int=2)}/{uuid.UUID(int=3)}"
_PAYLOAD = b"%PDF-1.7 synthetic document bytes for the fake-storage contract tests"
_TYPE = "application/pdf"


def test_fake_satisfies_the_port_protocol() -> None:
    """T-C02-01: the fake implements StoragePort structurally."""
    assert isinstance(InMemoryStorage(), StoragePort)


def test_put_head_get_roundtrip_preserves_bytes() -> None:
    """T-C02-02: stored size/type match; each get() returns an independent stream."""
    storage = InMemoryStorage()
    stored = storage.put(_KEY, io.BytesIO(_PAYLOAD), content_type=_TYPE)
    assert stored.key == _KEY
    assert stored.size_bytes == len(_PAYLOAD)
    assert stored.content_type == _TYPE

    meta = storage.head(_KEY)
    assert meta is not None
    assert meta.key == _KEY
    assert meta.size_bytes == len(_PAYLOAD)
    assert meta.content_type == _TYPE

    first = storage.get(_KEY)
    second = storage.get(_KEY)
    assert first.read() == _PAYLOAD
    assert second.read() == _PAYLOAD  # independent cursors, no shared state


def test_missing_object_is_indistinguishable_and_typed() -> None:
    """T-C02-03: head(missing) → None; get(missing) → ObjectMissingError."""
    storage = InMemoryStorage()
    assert storage.head(_KEY) is None
    with pytest.raises(ObjectMissingError):
        storage.get(_KEY)


def test_delete_is_idempotent_and_reports_existence() -> None:
    """T-C02-04: True then False, never an error; the object is gone afterwards.

    The bool means "was there something to delete" (F-C02-02, for review).
    """
    storage = InMemoryStorage()
    storage.put(_KEY, io.BytesIO(_PAYLOAD), content_type=_TYPE)

    assert storage.delete(_KEY) is True
    assert storage.delete(_KEY) is False  # missing is success, nothing to delete
    assert storage.head(_KEY) is None


def test_put_counts_bytes_and_validates_length() -> None:
    """T-C02-05: unknown length is counted; a wrong declared length is a bug."""
    storage = InMemoryStorage()
    stored = storage.put(_KEY, io.BytesIO(_PAYLOAD), content_type=_TYPE)
    assert stored.size_bytes == len(_PAYLOAD)  # counted, not declared

    with pytest.raises(ValueError, match="does not match content_length"):
        storage.put(
            _KEY,
            io.BytesIO(_PAYLOAD),
            content_type=_TYPE,
            content_length=len(_PAYLOAD) + 1,
        )


def test_failure_hook_raises_storage_unavailable_per_operation() -> None:
    """T-C02-06: simulated outages are typed and scoped to one operation."""
    calls: list[str] = []

    def hook(operation: str) -> Exception | None:
        calls.append(operation)
        if operation == "delete":
            return RuntimeError("simulated provider outage")
        return None

    storage = InMemoryStorage(failure_hook=hook)
    storage.put(_KEY, io.BytesIO(_PAYLOAD), content_type=_TYPE)
    assert storage.get(_KEY).read() == _PAYLOAD
    assert storage.head(_KEY) is not None

    with pytest.raises(StorageUnavailableError, match="delete"):
        storage.delete(_KEY)

    assert calls == ["put", "get", "head", "delete"]
    assert _KEY in storage.snapshot()  # the failed delete removed nothing
