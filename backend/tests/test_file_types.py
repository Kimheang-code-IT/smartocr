"""Which files Documents can store (DEC-36)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from app.shared.file_types import _TYPES, INLINE_TYPES, STORED_TYPES, recognize

PNG, ZIP = b"\x89PNG\r\n\x1a\n....", b"PK\x03\x04...."


@pytest.mark.parametrize(
    "name, data, expected",
    [
        ("photo", PNG, "image/png"),
        ("photo.jpg", PNG, "image/png"),  # the bytes win between image types
        ("list.CSV", "ឈ្មោះ,2".encode(), "text/csv"),
        ("list.txt", "utf-16".encode("utf-16"), "text/plain"),
        ("BMW.txt", b"BMW is a car", "text/plain"),
        ("draw.bmp", b"BM....", "image/bmp"),
        ("book.xlsx", ZIP, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        ("clip.mp4", b"\x00\x00\x00\x18ftypmp42", "video/mp4"),
        ("sound.wav", b"RIFF....WAVEfmt ", "audio/wav"),
        ("page.html", b"<script>", "text/html"),
        # The name and the bytes do not agree, or the type is not offered.
        ("book.xlsx", b"plain text", None),
        ("notes.txt", b"MZ\x90\x00\x03", None),
        ("tool.exe", b"MZ\x90\x00\x03", None),
        ("tool.exe", b"BM....", None),
        ("report.pdf", b"MZ\x90\x00\x03", None),
        ("files.zip", ZIP, None),
        ("notes", b"plain text", None),
    ],
)
def test_the_name_and_the_bytes_must_agree(name, data, expected):
    assert recognize(name, data) == expected


def test_every_type_that_the_frontend_offers_is_known():
    source = Path(__file__).parents[2] / "frontend/lib/config/env.ts"
    if not source.exists():
        pytest.skip("the frontend is not in this folder")
    block = source.read_text("utf-8").split("DOCUMENT_EXTENSIONS")[1].split("];")[0]
    offered = set(re.findall(r'"(\w+)"', block))
    assert offered - set(_TYPES) == {"webp", "gif", "bmp", "tif", "tiff"}  # known by their bytes


def test_nothing_with_a_script_is_shown_inline():
    assert STORED_TYPES - INLINE_TYPES >= {"text/html", "image/svg+xml", "text/plain", "application/json"}
