"""Runs the StoragePort contract against the in-memory fake (C02.05).

The R2 adapter will get a sibling module with its own ``make_storage`` once
B-06/B-11 allow it. AI-written under DEC-23.
"""

from __future__ import annotations

from app.shared.storage.memory import InMemoryStorage
from tests.storage_contract import StoragePortContract


class TestInMemoryStorageContract(StoragePortContract):
    def make_storage(self) -> InMemoryStorage:
        return InMemoryStorage()
