"""A placeholder OCR engine for a developer's computer (DEC-33).

**It does not read the document.** It returns a clearly marked text with facts
about the file, so the queue, the worker and the screens can be tried before the
real model exists. ``Settings`` refuses it outside development. Kimheang's engine
adapter and page renderer replace the two classes below.
"""

from __future__ import annotations

import hashlib
import io
import re
from collections.abc import Callable, Iterator
from typing import BinaryIO

from app.modules.ocr.attempts import ClaimedJob
from app.modules.ocr.processing import PageSource, PermanentEngineError
from app.shared.imaging import ImageMetadataError, read_image_size
from app.shared.storage.port import StoragePort

LABEL = "[DEVELOPMENT ENGINE - NOT REAL OCR]"
#: "/Type /Page" but not "/Type /Pages". It misses pages inside compressed object
#: streams; the real renderer will use a PDF library.
_PDF_PAGE = re.compile(rb"/Type\s*/Page(?![A-Za-z])")


class DevelopmentEngine:
    def recognize(self, image: BinaryIO, *, page_number: int) -> bytes:
        data = image.read()
        if data.startswith(b"%PDF"):
            facts = "PDF file"
        else:
            try:
                size = read_image_size(data)
            except ImageMetadataError as error:
                raise PermanentEngineError("the image cannot be read") from error
            facts = f"image of {size.width_px} x {size.height_px} pixels"
        fingerprint = hashlib.sha256(data).hexdigest()[:12]
        return (
            f"{LABEL}\nPage {page_number}: {facts}, {len(data)} bytes, fingerprint {fingerprint}.\n"
            "The real OCR model is not connected, so no text was read."
        ).encode()


class WholeFilePage:
    """Hands the engine the complete original file for each page."""

    def __init__(self, page_number: int, data: bytes) -> None:
        self.page_number = page_number
        self._data = data

    def open(self) -> BinaryIO:
        return io.BytesIO(self._data)


def stored_pages(storage: StoragePort) -> Callable[[ClaimedJob], Iterator[PageSource]]:
    def pages_for(job: ClaimedJob) -> Iterator[PageSource]:
        with storage.get(job.storage_key) as stream:
            data = stream.read()
        count = 1
        if job.mime_type == "application/pdf":
            if b"/Encrypt" in data:
                raise PermanentEngineError("the PDF is protected")
            count = max(1, len(_PDF_PAGE.findall(data)))
        for number in range(1, count + 1):
            yield WholeFilePage(number, data)

    return pages_for
