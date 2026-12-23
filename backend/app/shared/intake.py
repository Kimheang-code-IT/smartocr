"""Document-intake inspection: sniffing, hashing and size accounting (PROVISIONAL).

Implements the MECHANISM behind C01-I2/C01-I3/C01-I4 and the team's upload
quality gates: detect the real content type from the bytes (not the client's
claim, M-13), compute ``content_sha256`` over exactly the stored bytes and
count them.

NO APPROVED POLICY LIVES HERE: the allowed MIME list and the maximum size are
unapproved (C01 §2.3; A02 Q3) and must be passed in by the caller on every
call. This module defines no default and no module-level limit constant.

Detection is a signature check, not full file validation: a corrupt file
with a valid header still sniffs as its nominal type. Deep validation (PDF
page limits, decompression safety) is upload-saga work (C04) and waits for
the reviewed contract. Known weakness: the BMP signature ``BM`` is two
bytes and can match text (recorded and tested as a limitation).

Status: provisional mechanism code, AI-assisted under `DEC-14`; unreviewed;
`B-05` (contract review) open.
"""

from __future__ import annotations

import hashlib
from collections.abc import Collection
from dataclasses import dataclass
from typing import BinaryIO

#: PDF allows the header to sit within the first 1024 bytes of the file.
_SNIFF_WINDOW = 1024

#: The content types this sniffer can detect. This is a DETECTION capability
#: list, NOT an approved upload allow-list (A02 Q3 is open).
DETECTABLE_MIME_TYPES = frozenset(
    {
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/gif",
        "image/tiff",
        "image/bmp",
        "image/webp",
    }
)


@dataclass(frozen=True, slots=True)
class InspectedContent:
    """What intake learned from the bytes themselves (C01-I2/C01-I3)."""

    size_bytes: int
    content_sha256: str
    detected_mime_type: str | None


class IntakeValidationError(ValueError):
    """Base class for intake policy violations (reason in the message).

    Provisional and intake-local: these map to the A02 §5 codes
    (``VALIDATION_FAILED`` / ``PAYLOAD_TOO_LARGE`` / ``UNSUPPORTED_MEDIA_TYPE``)
    once the shared error registry exists (B05 §3.2). They are not that
    registry and are not created here.
    """


class EmptyDocument(IntakeValidationError):
    """The stream had zero bytes; ``documents.size_bytes > 0`` (C01-I4)."""


class DocumentTooLarge(IntakeValidationError):
    """The stream exceeded the caller-supplied maximum (A02 Q3 policy)."""


class UnsupportedContentType(IntakeValidationError):
    """Sniffed content is unknown or not in the caller-supplied allow-list."""


def sniff_content_type(prefix: bytes | bytearray) -> str | None:
    """Return the detected MIME type from the leading bytes, or ``None``.

    Fixed-offset signatures are checked first; the PDF header is searched
    within the sniff window because PDF allows bytes before it.
    """
    if not isinstance(prefix, (bytes, bytearray)):
        raise TypeError("prefix must be bytes or bytearray")
    data = bytes(prefix)
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if data.startswith((b"II*\x00", b"MM\x00*")):
        return "image/tiff"
    if len(data) >= 12 and data[0:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"BM"):
        # Weak two-byte signature — recorded limitation (see module docstring).
        return "image/bmp"
    if b"%PDF-" in data[:_SNIFF_WINDOW]:
        return "application/pdf"
    return None


def inspect_stream(stream: BinaryIO, *, chunk_size: int = 65536) -> InspectedContent:
    """Consume ``stream`` fully and return size, sha256 and sniffed MIME type.

    The stream is read to EOF and is NOT rewound; the caller owns its
    lifecycle. C01-I3: the hash is over exactly the bytes that were stored.

    This function has no size limit by design: it is the inspection primitive
    for content the caller already bounds. Untrusted upload streams must go
    through :func:`read_bounded` first (F-INT-01), otherwise an oversized
    stream is buffered before any policy can reject it.

    A stream that returns ``None`` (non-blocking mode, unsupported here) is
    rejected with ``ValueError`` rather than treated as EOF, because treating
    it as EOF would silently hash a truncated document.
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    digest = hashlib.sha256()
    size = 0
    window = bytearray()
    while True:
        chunk = stream.read(chunk_size)
        if chunk is None:
            raise ValueError("stream returned None; non-blocking streams are not supported")
        if not chunk:
            break
        if not isinstance(chunk, bytes):
            chunk = bytes(chunk)
        digest.update(chunk)
        size += len(chunk)
        if len(window) < _SNIFF_WINDOW:
            window.extend(chunk[: _SNIFF_WINDOW - len(window)])
    return InspectedContent(
        size_bytes=size,
        content_sha256=digest.hexdigest(),
        detected_mime_type=sniff_content_type(bytes(window)),
    )


def read_bounded(
    stream: BinaryIO,
    *,
    max_bytes: int,
    chunk_size: int = 65536,
) -> bytes:
    """Read an untrusted stream, refusing to exceed ``max_bytes`` (F-INT-01).

    The limit is enforced **while reading**, not after: at most
    ``max_bytes + 1`` bytes are consumed from a conforming stream, so an
    oversized upload can never be buffered in full. Short reads are handled
    by looping; the stream is never rewound, so non-seekable streams work.
    ``max_bytes`` is the caller's policy (A02 Q3) and has no default.

    Raises :class:`DocumentTooLarge` as soon as more than ``max_bytes`` have
    been read. The returned bytes for an accepted stream are complete and
    identical to what was read, so hashing/accounting downstream stays exact.

    A stream that returns ``None`` (possible only in non-blocking mode, which
    this mechanism does not support) raises ``ValueError`` rather than being
    silently treated as EOF.
    """
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive")
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")

    chunks: list[bytes] = []
    total = 0
    while total <= max_bytes:
        # Ask for one byte past the limit only when the limit is reached, so
        # the oversized case stops at exactly max_bytes + 1 consumed bytes.
        want = min(chunk_size, max_bytes + 1 - total)
        chunk = stream.read(want)
        if chunk is None:
            raise ValueError("stream returned None; non-blocking streams are not supported")
        if not chunk:
            break
        if not isinstance(chunk, bytes):
            chunk = bytes(chunk)
        chunks.append(chunk)
        total += len(chunk)
        if total > max_bytes:
            raise DocumentTooLarge(
                f"document exceeds the caller-supplied maximum of {max_bytes} bytes"
            )
    return b"".join(chunks)


def validate_intake(
    content: InspectedContent,
    *,
    allowed_mime_types: Collection[str],
    max_bytes: int,
) -> InspectedContent:
    """Enforce the caller's policy over inspected content; return it unchanged.

    ``allowed_mime_types`` and ``max_bytes`` are REQUIRED keyword arguments:
    no approved value exists yet (C01 §2.3 / A02 Q3), so this function
    refuses to guess and has no defaults. Checks run in a fixed, documented
    order — empty, then size, then content type — so callers can predict
    which error wins.
    """
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive")
    if content.size_bytes == 0:
        raise EmptyDocument("document is empty; size_bytes must be positive (C01-I4)")
    if content.size_bytes > max_bytes:
        raise DocumentTooLarge(
            f"document is {content.size_bytes} bytes; the caller-supplied maximum is {max_bytes}"
        )
    detected = content.detected_mime_type
    if detected is None:
        raise UnsupportedContentType("the content type could not be detected from the bytes")
    if detected not in allowed_mime_types:
        raise UnsupportedContentType(f"detected content type {detected!r} is not allowed")
    return content
