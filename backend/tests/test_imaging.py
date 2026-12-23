"""Unit tests for the stdlib image-header parsing slice (T-IMG-01…05).

Covers PNG IHDR and JPEG SOF dimension parsing with crafted minimal headers
(no binary fixtures). PDF pages and DPI are deliberately absent (B-06: no
new dependency; D05.02: coordinate preprocessing ownership with Kimheang).
Run WITHOUT a database (unit suite).
"""

from __future__ import annotations

import struct

import pytest

from app.shared.imaging import (
    ImageMetadataError,
    ImageSize,
    read_image_size,
    read_jpeg_size,
    read_png_size,
)


def _png(width: int, height: int) -> bytes:
    ihdr = struct.pack(">II5B", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", len(ihdr)) + b"IHDR" + ihdr + b"\x00" * 4


def _jpeg(width: int, height: int) -> bytes:
    app0 = (
        b"\xff\xe0"
        + struct.pack(">H", 16)
        + b"JFIF\x00\x01\x02\x00\x00\x01\x00\x01\x00\x00"
    )
    sof0 = (
        b"\xff\xc0"
        + struct.pack(">H", 17)
        + b"\x08"
        + struct.pack(">HH", height, width)
        + b"\x03\x01\x22\x00\x02\x11\x01\x03\x11\x01"
    )
    return b"\xff\xd8" + app0 + sof0 + b"\xff\xda" + struct.pack(">H", 8)


def test_png_dimensions_are_parsed_exactly() -> None:
    """T-IMG-01: IHDR width/height round-trip from a crafted header."""
    assert read_png_size(_png(1234, 567)) == ImageSize(width_px=1234, height_px=567)
    assert read_png_size(_png(1, 1)) == ImageSize(width_px=1, height_px=1)


@pytest.mark.parametrize(
    "bad",
    [
        b"not a png at all" + _png(4, 4)[8:],  # bad signature
        b"\x89PNG\r\n\x1a\nIHDR",  # truncated before the dimensions
        _png(0, 10),  # zero width
        _png(10, 0),  # zero height
    ],
)
def test_png_rejects_broken_headers(bad: bytes) -> None:
    """T-IMG-02: bad signature, truncation and non-positive dimensions are typed errors."""
    with pytest.raises(ImageMetadataError):
        read_png_size(bad)


def test_jpeg_dimensions_are_parsed_after_app_segments() -> None:
    """T-IMG-03: SOF is found behind APP0 and its size is exact."""
    assert read_jpeg_size(_jpeg(640, 480)) == ImageSize(width_px=640, height_px=480)
    assert read_jpeg_size(_jpeg(1920, 1080)) == ImageSize(width_px=1920, height_px=1080)


def test_jpeg_rejects_missing_or_truncated_sof() -> None:
    """T-IMG-04: SOS without SOF, and a cut-off SOF, are typed errors."""
    no_sof = b"\xff\xd8" + b"\xff\xda" + struct.pack(">H", 8)
    with pytest.raises(ImageMetadataError, match="SOF"):
        read_jpeg_size(no_sof)

    truncated_sof = b"\xff\xd8" + b"\xff\xc0" + struct.pack(">H", 17) + b"\x08\x07"
    with pytest.raises(ImageMetadataError):
        read_jpeg_size(truncated_sof)


def test_dispatcher_routes_by_signature() -> None:
    """T-IMG-05: read_image_size dispatches PNG/JPEG and rejects the rest."""
    assert read_image_size(_png(800, 600)) == ImageSize(width_px=800, height_px=600)
    assert read_image_size(_jpeg(320, 240)) == ImageSize(width_px=320, height_px=240)

    with pytest.raises(ImageMetadataError, match="only PNG and JPEG"):
        read_image_size(b"GIF89a not supported by the stdlib slice")
