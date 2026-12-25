"""The development storage folder must pass the same contract as every adapter (DEC-33)."""

from __future__ import annotations

import io
import uuid

import pytest

from app.shared.storage.keys import InvalidObjectKey
from app.shared.storage.local import LocalStorage
from tests.storage_contract import StoragePortContract


class TestLocalStorageContract(StoragePortContract):
    @pytest.fixture(autouse=True)
    def _folder(self, tmp_path):
        self.root = tmp_path / "objects"

    def make_storage(self) -> LocalStorage:
        return LocalStorage(self.root)

    def test_a_key_cannot_leave_the_folder(self):
        with pytest.raises(InvalidObjectKey):
            self.make_storage().put(f"{uuid.uuid4()}/documents/../../x", io.BytesIO(b"x"), content_type="a/b")

    def test_another_process_sees_the_object(self):
        key = self.new_key()
        self.make_storage().put(key, io.BytesIO(b"data"), content_type="image/png")
        assert LocalStorage(self.root).head(key).size_bytes == 4
