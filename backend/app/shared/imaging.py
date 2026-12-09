"""Page/image header parsing for OCR preprocessing (PROVISIONAL, stdlib only).

Extracts pixel dimensions for PNG and JPEG without third-party libraries
(``B-06`` is open: no new dependency may be added without Kimheang's
agreement). This is the dependency-free slice of the preprocessing
utilities: it feeds ``document_pages.width_px``/``height_px`` (B03 draft)
and later OCR preprocessing. PDF page counting and DPI-aware rendering are
deliberately NOT here — they need an approved library, and PDF-preprocessing
ownership must be coordinated with Kimheang (V2 ``D05.02``).

Status: provisional mechanism code, AI-assisted under `DEC-14`; unreviewed.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_JPEG_SOI = b"\xff\xd8"
#: SOF markers carry the frame header; DHT (C4), JPG/DNL (C8) and DAC (CC)
#: do not. RST (D0–D7), TEM (01), SOI (D8) and EOI (D9) carry no length.
_SOF_MARKERS = frozenset(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}
_NO_LENGTH_MARKERS = frozenset({0x01, 0xD8, 0xD9}) | set(range(0xD0, 0xD8))

_MAX_DIMENSION = 0x7FFFFFFF


class ImageMetadataError(ValueError):
    """The bytes are not a supported or complete-enough PNG/JPEG image."""


@dataclass(frozen=True, slots=True)
class ImageSize:
    """Pixel dimensions parsed from an image header."""

    width_px: int
    height_px: int


def read_png_size(data: bytes | bytearray) -> ImageSize:
    """Read the dimensions from the mandatory first (IHDR) chunk."""
    data = bytes(data)
    if not data.startswith(_PNG_SIGNATURE):
        raise ImageMetadataError("missing PNG signature")
    if len(data) < 24:
        raise ImageMetadataError("truncated PNG: IHDR chunk header not present")
    (chunk_length,) = struct.unpack(">I", data[8:12])
    if data[12:16] != b"IHDR":
        raise ImageMetadataError("the first PNG chunk is not IHDR")
    if chunk_length < 13:
        raise ImageMetadataError("IHDR chunk is too short")
    width, height = struct.unpack(">II", data[16:24])
    return _checked_size(width, height, "PNG")


def read_jpeg_size(data: bytes | bytearray) -> ImageSize:
    """Scan JPEG markers until the first SOF frame header; read its size."""
    data = bytes(data)
    if not data.startswith(_JPEG_SOI):
        raise ImageMetadataError("missing JPEG SOI marker")
    offset = 2
    while offset + 4 <= len(data):
        if data[offset] != 0xFF:
            offset += 1
            continue
        marker = data[offset + 1]
        if marker == 0xFF:
            # Consecutive fill bytes before a real marker.
            offset += 1
            continue
        if marker in _SOF_MARKERS:
            if offset + 9 > len(data):
                raise ImageMetadataError("truncated JPEG SOF segment")
            (segment_length,) = struct.unpack(">H", data[offset + 2 : offset + 4])
            if segment_length < 6:
                raise ImageMetadataError("JPEG SOF segment is too short")
            # SOF layout: FF, marker, length(2), precision(1), height(2), width(2).
            height, width = struct.unpack(">HH", data[offset + 5 : offset + 9])
            return _checked_size(width, height, "JPEG")
        if marker in _NO_LENGTH_MARKERS:
            offset += 2
            continue
        if offset + 4 > len(data):
            raise ImageMetadataError("truncated JPEG segment header")
        (segment_length,) = struct.unpack(">H", data[offset + 2 : offset + 4])
        offset += 2 + segment_length
    raise ImageMetadataError("no JPEG SOF frame header found")


def read_image_size(data: bytes | bytearray) -> ImageSize:
    """Dispatch on the signature; only PNG and JPEG are supported."""
    data = bytes(data)
    if data.startswith(_PNG_SIGNATURE):
        return read_png_size(data)
    if data.startswith(_JPEG_SOI):
        return read_jpeg_size(data)
    raise ImageMetadataError("only PNG and JPEG headers can be parsed (stdlib-only slice)")


def _checked_size(width: int, height: int, kind: str) -> ImageSize:
    if not (0 < width <= _MAX_DIMENSION) or not (0 < height <= _MAX_DIMENSION):
        raise ImageMetadataError(f"{kind} dimensions out of range: {width}x{height}")
    return ImageSize(width_px=width, height_px=height)
