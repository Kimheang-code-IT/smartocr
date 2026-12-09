"""Unit tests for the C01 intake mechanism: sniffing, hashing, policy (T-C01-01…05).

They assert the MECHANISM only: sha256/size accounting (C01-I3/I4), signature
sniffing (C01-I2 / M-13) and caller-supplied policy enforcement — no
approved MIME/size policy exists anywhere in code (C01 §2.3). Run WITHOUT a
database (unit suite).
"""

from __future__ import annotations

import hashlib
import io

import pytest

from app.shared.intake import (
    DETECTABLE_MIME_TYPES,
    DocumentTooLarge,
    EmptyDocument,
    InspectedContent,
    UnsupportedContentType,
    inspect_stream,
    sniff_content_type,
    validate_intake,
)


def test_sha256_and_size_match_hashlib_across_chunk_boundaries() -> None:
    """T-C01-01: the digest/size equal hashlib over the same bytes; the stream is consumed."""
    payload = bytes(range(256)) * 9 + b"tail"  # 2308 bytes
    stream = io.BytesIO(payload)

    result = inspect_stream(stream, chunk_size=1000)  # forces 1000+1000+308 chunks

    assert result.size_bytes == len(payload)
    assert result.content_sha256 == hashlib.sha256(payload).hexdigest()
    assert stream.read() == b""  # consumed, never rewound (C01-I3: hash == stored bytes)


@pytest.mark.parametrize(
    ("prefix", "expected"),
    [
        (b"%PDF-1.7\n...", "application/pdf"),
        (b"j" * 200 + b"%PDF-1.4 junk-before-header", "application/pdf"),
        (b"\x89PNG\r\n\x1a\nrest-of-header", "image/png"),
        (b"\xff\xd8\xff\xe0\x00\x10JFIF", "image/jpeg"),
        (b"GIF89a\x01\x00", "image/gif"),
        (b"GIF87a\x01\x00", "image/gif"),
        (b"II*\x00\x08\x00", "image/tiff"),
        (b"MM\x00*\x00\x00", "image/tiff"),
        (b"RIFF\x24\x00\x00\x00WEBPVP8 ", "image/webp"),
        (b"BM\x36\x00\x00\x00rest", "image/bmp"),
    ],
)
def test_sniff_detects_each_supported_signature(prefix: bytes, expected: str) -> None:
    """T-C01-02: all seven supported types are detected; unknown bytes → None."""
    assert sniff_content_type(prefix) == expected
    assert expected in DETECTABLE_MIME_TYPES

    assert sniff_content_type(b"plain text that starts with neither signature") is None
    assert sniff_content_type(b"") is None


def _content(size: int, mime: str | None) -> InspectedContent:
    return InspectedContent(size_bytes=size, content_sha256="0" * 64, detected_mime_type=mime)


def test_validation_order_and_typed_errors() -> None:
    """T-C01-03: empty → size → type, each with its own typed error."""
    allowed = {"application/pdf", "image/png"}

    with pytest.raises(EmptyDocument):
        validate_intake(_content(0, None), allowed_mime_types=allowed, max_bytes=100)

    with pytest.raises(DocumentTooLarge):
        validate_intake(
            _content(101, "application/pdf"), allowed_mime_types=allowed, max_bytes=100
        )

    with pytest.raises(UnsupportedContentType, match="could not be detected"):
        validate_intake(_content(10, None), allowed_mime_types=allowed, max_bytes=100)

    with pytest.raises(UnsupportedContentType, match="not allowed"):
        validate_intake(
            _content(10, "image/gif"), allowed_mime_types=allowed, max_bytes=100
        )


def test_policy_arguments_are_required_and_allowed_content_passes() -> None:
    """T-C01-04: no hidden defaults — policy must be supplied; valid content passes unchanged."""
    content = _content(10, "image/png")

    with pytest.raises(TypeError):
        validate_intake(content)  # type: ignore[misc]

    result = validate_intake(
        content, allowed_mime_types={"image/png"}, max_bytes=10
    )
    assert result is content


def test_weak_bmp_signature_is_a_recorded_limitation() -> None:
    """T-C01-05: two-byte 'BM' can match text — the limitation is explicit, not hidden."""
    assert sniff_content_type(b"BM hello, I am actually plain text") == "image/bmp"


def test_pdf_header_must_fit_inside_the_1024_byte_window() -> None:
    """The PDF header is searched for, but its five bytes must fit inside the window."""
    fits = b"j" * 1019 + b"%PDF-1.7\n"  # starts at 1019; bytes occupy 1019..1023
    assert sniff_content_type(fits[:1024]) == "application/pdf"

    outside = b"j" * 1020 + b"%PDF-1.7\n"  # only four header bytes fit before 1024
    assert sniff_content_type(outside[:1024]) is None


class _NoneReadStream:
    """A non-blocking-style stream: ``read`` returns ``None`` instead of bytes."""

    def read(self, n: int = -1) -> None:  # type: ignore[override]
        return None


def test_inspect_stream_rejects_none_read_instead_of_truncating() -> None:
    """Review fix: a ``None`` read must not be mistaken for EOF (would hash a truncated doc)."""
    with pytest.raises(ValueError, match="stream returned None"):
        inspect_stream(_NoneReadStream())
