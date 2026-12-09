"""In-memory ``StoragePort`` fake (C02.05, PROVISIONAL).

Test and labeled-demo support ONLY — never a production adapter: bytes live
in process memory (no durability, no isolation between processes, no
credentials). Real storage evidence can only come from the reviewed R2
adapter once ``B-11`` is resolved.
"""

from __future__ import annotations

from collections.abc import Callable
from io import BytesIO
from typing import BinaryIO

from app.shared.storage.port import (
    ObjectMeta,
    ObjectMissingError,
    StorageUnavailableError,
    StoredObject,
)

#: Receives the operation name ("put"/"get"/"head"/"delete") and returns an
#: exception to wrap in ``StorageUnavailableError``, or ``None`` to proceed.
#: Lets tests simulate storage outages (the C04 compensation tests will need
#: this) without monkeypatching the adapter.
FailureHook = Callable[[str], "Exception | None"]


class InMemoryStorage:
    """A minimal, honest fake of the ``StoragePort`` contract."""

    def __init__(self, *, failure_hook: FailureHook | None = None) -> None:
        self._objects: dict[str, tuple[bytes, str]] = {}
        self._failure_hook = failure_hook

    def _check_failure(self, operation: str) -> None:
        if self._failure_hook is None:
            return
        failure = self._failure_hook(operation)
        if failure is not None:
            raise StorageUnavailableError(
                f"storage failure injected for operation {operation!r}"
            ) from failure

    def put(
        self,
        key: str,
        stream: BinaryIO,
        *,
        content_type: str,
        content_length: int | None = None,
    ) -> StoredObject:
        self._check_failure("put")
        payload = stream.read()
        if not isinstance(payload, bytes):
            raise TypeError("stream.read() must return bytes")
        if content_length is not None and len(payload) != content_length:
            raise ValueError(
                f"stream length {len(payload)} does not match content_length {content_length}"
            )
        # Overwrite is permitted (like an S3 PUT), but keys built by
        # build_document_key() are unique per object UUID, so an overwrite
        # indicates an upstream bug (C03.04), not a supported flow.
        self._objects[key] = (payload, content_type)
        return StoredObject(key=key, size_bytes=len(payload), content_type=content_type)

    def get(self, key: str) -> BinaryIO:
        self._check_failure("get")
        entry = self._objects.get(key)
        if entry is None:
            raise ObjectMissingError(f"no object stored at {key!r}")
        return BytesIO(entry[0])

    def head(self, key: str) -> ObjectMeta | None:
        self._check_failure("head")
        entry = self._objects.get(key)
        if entry is None:
            return None
        payload, content_type = entry
        return ObjectMeta(key=key, size_bytes=len(payload), content_type=content_type)

    def delete(self, key: str) -> bool:
        self._check_failure("delete")
        return self._objects.pop(key, None) is not None

    def snapshot(self) -> dict[str, bytes]:
        """Test-support view of the stored payloads (NOT part of the port)."""
        return {key: payload for key, (payload, _content_type) in self._objects.items()}
