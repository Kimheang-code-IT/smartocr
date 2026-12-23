"""Reusable StoragePort contract (V2.0 C02.05, preparing C02.06).

Every storage adapter must pass these checks: today the in-memory fake,
later the Cloudflare R2 adapter once its library (``B-06``) and bucket
(``B-11``) are approved. A real-bucket run is then one subclass that provides
``make_storage`` and ``new_key``; nothing here changes.

The class name does not start with ``Test`` on purpose, so pytest collects it
only through a subclass. AI-written under ``DEC-23``; synthetic payloads only.
"""

from __future__ import annotations

import hashlib
import io
import uuid

import pytest

from app.shared.storage.integrity import (
    ObjectIntegrityError,
    read_object_bytes,
    verify_stored_object,
)
from app.shared.storage.keys import build_document_key
from app.shared.storage.port import ObjectMissingError, StoragePort

PAYLOAD = b"%PDF-1.4\n" + bytes(range(256)) * 4  # includes every byte value


class StoragePortContract:
    """Subclass and implement ``make_storage``; optionally override ``new_key``."""

    def make_storage(self) -> StoragePort:  # pragma: no cover - provided by subclasses
        raise NotImplementedError

    def new_key(self) -> str:
        return build_document_key(uuid.uuid4(), uuid.uuid4())

    def test_contract_01_put_then_head_and_get_return_the_same_bytes(self):
        storage, key = self.make_storage(), self.new_key()
        stored = storage.put(key, io.BytesIO(PAYLOAD), content_type="application/pdf",
                             content_length=len(PAYLOAD))
        assert (stored.key, stored.size_bytes) == (key, len(PAYLOAD))
        meta = storage.head(key)
        assert meta is not None and meta.size_bytes == len(PAYLOAD)
        assert meta.content_type == "application/pdf"
        stream = storage.get(key)
        try:
            assert stream.read() == PAYLOAD  # byte-exact, no text-mode conversion
        finally:
            stream.close()  # the caller owns the stream

    def test_contract_02_unknown_length_is_counted(self):
        storage, key = self.make_storage(), self.new_key()
        stored = storage.put(key, io.BytesIO(PAYLOAD), content_type="application/pdf")
        assert stored.size_bytes == len(PAYLOAD)

    def test_contract_03_wrong_declared_length_is_refused_and_stores_nothing(self):
        storage, key = self.make_storage(), self.new_key()
        with pytest.raises(ValueError):
            storage.put(key, io.BytesIO(PAYLOAD), content_type="application/pdf",
                        content_length=len(PAYLOAD) + 1)
        assert storage.head(key) is None

    def test_contract_04_missing_object_head_is_none_and_get_is_typed(self):
        storage, key = self.make_storage(), self.new_key()
        assert storage.head(key) is None
        with pytest.raises(ObjectMissingError):
            storage.get(key)

    def test_contract_05_delete_reports_existence_and_is_idempotent(self):
        storage, key = self.make_storage(), self.new_key()
        storage.put(key, io.BytesIO(PAYLOAD), content_type="application/pdf")
        assert storage.delete(key) is True
        assert storage.delete(key) is False  # nothing left: not an error
        assert storage.head(key) is None

    def test_contract_06_integrity_check_passes_for_intact_bytes(self):
        storage, key = self.make_storage(), self.new_key()
        storage.put(key, io.BytesIO(PAYLOAD), content_type="application/pdf")
        result = verify_stored_object(
            storage, key, expected_size=len(PAYLOAD),
            expected_sha256=hashlib.sha256(PAYLOAD).hexdigest(),
        )
        assert result.size_bytes == len(PAYLOAD)
        assert read_object_bytes(storage, key, max_bytes=len(PAYLOAD)) == PAYLOAD

    def test_contract_07_integrity_check_detects_a_different_object(self):
        storage, key = self.make_storage(), self.new_key()
        storage.put(key, io.BytesIO(PAYLOAD[:-1] + b"X"), content_type="application/pdf")
        with pytest.raises(ObjectIntegrityError):
            verify_stored_object(
                storage, key, expected_size=len(PAYLOAD),
                expected_sha256=hashlib.sha256(PAYLOAD).hexdigest(),
            )

    def test_contract_08_keys_are_independent(self):
        storage = self.make_storage()
        first, second = self.new_key(), self.new_key()
        storage.put(first, io.BytesIO(b"one"), content_type="application/pdf")
        storage.put(second, io.BytesIO(b"two"), content_type="application/pdf")
        storage.delete(first)
        stream = storage.get(second)
        try:
            assert stream.read() == b"two"
        finally:
            stream.close()
