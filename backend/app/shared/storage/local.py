"""``StoragePort`` on a local folder, for development only (DEC-33).

It lets the API and the worker, two processes on one computer, share uploaded
files until the R2 adapter exists (``B-06``, ``B-11``). ``Settings`` refuses
``STORAGE_DIR`` outside development.

Every object is two files: the bytes, and a ``.json`` file with the content type.
Keys go through ``parse_object_key``, so a key can never point outside the folder.
"""

from __future__ import annotations

import json
import os
import shutil
import tempfile
from pathlib import Path
from typing import BinaryIO

from app.shared.storage.keys import parse_object_key
from app.shared.storage.port import (
    ObjectMeta,
    ObjectMissingError,
    StorageUnavailableError,
    StoredObject,
)


class LocalStorage:
    def __init__(self, root: Path) -> None:
        self._root = root

    def _path(self, key: str) -> Path:
        parse_object_key(key)
        return self._root / key

    def put(
        self, key: str, stream: BinaryIO, *, content_type: str, content_length: int | None = None
    ) -> StoredObject:
        path = self._path(key)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            # Write under a temporary name first, so a reader never sees half a file.
            handle, temporary = tempfile.mkstemp(dir=path.parent)
            try:
                with os.fdopen(handle, "wb") as target:
                    shutil.copyfileobj(stream, target)
                    size = target.tell()
                if content_length is not None and size != content_length:
                    raise ValueError(f"stream length {size} does not match content_length {content_length}")
                _meta_path(path).write_text(json.dumps({"content_type": content_type}))
                os.replace(temporary, path)
            finally:
                Path(temporary).unlink(missing_ok=True)
        except OSError as error:
            raise StorageUnavailableError("the local storage folder cannot be written") from error
        return StoredObject(key=key, size_bytes=size, content_type=content_type)

    def get(self, key: str) -> BinaryIO:
        try:
            return self._path(key).open("rb")
        except FileNotFoundError:
            raise ObjectMissingError("the object does not exist") from None
        except OSError as error:
            raise StorageUnavailableError("the local storage folder cannot be read") from error

    def head(self, key: str) -> ObjectMeta | None:
        path = self._path(key)
        try:
            size = path.stat().st_size
            meta = json.loads(_meta_path(path).read_text())
        except FileNotFoundError:
            return None
        except OSError as error:
            raise StorageUnavailableError("the local storage folder cannot be read") from error
        return ObjectMeta(key=key, size_bytes=size, content_type=meta["content_type"])

    def delete(self, key: str) -> None:
        path = self._path(key)
        try:
            path.unlink(missing_ok=True)
            _meta_path(path).unlink(missing_ok=True)
        except OSError as error:
            raise StorageUnavailableError("the local storage folder cannot be changed") from error


def _meta_path(path: Path) -> Path:
    return path.with_name(path.name + ".json")
