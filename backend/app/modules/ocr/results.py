"""Validation of untrusted OCR page output before persistence (PROVISIONAL).

Implements the persistence-side invariants already drafted in
``C01-D01-E01-schema-inputs-2026-12-07.md`` §4 (E01-P1/P2/P8) and the team
quality gate "treat OCR output as untrusted: validate encoding, size,
structure and page order before persistence".

This module validates CALLER-SUPPLIED page results; it deliberately does
NOT define the model output contract (D5 is open: no confidence, no field
shapes, no model metadata here) and it never persists anything (E02 is
gated on the reviewed schema/contracts). Limits are unapproved (E01-P7),
so ``max_pages`` and ``max_raw_bytes_per_page`` are required arguments —
no constant in code.

Gaps in page numbers are ALLOWED on purpose: a batch may legitimately
contain only the successful pages of a partial run; whether and how a
partial batch becomes visible is the E02 partial-failure policy, which is
open and not decided here. Empty ``raw_text`` is also allowed: a blank
page is honest model output (E01-P2 stores the model's output exactly).
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class PageResultInput:
    """One untrusted page result awaiting validation (1-based, E01-P1)."""

    page_number: int
    raw_text: str


class ResultValidationError(ValueError):
    """Base class for untrusted-result rejections (reason in the message)."""


class UndecodableResult(ResultValidationError):
    """The bytes are not decodable — a page failure, not a partial row (E01-P8)."""


class InvalidPageNumber(ResultValidationError):
    """The page number is not a positive 1-based integer (E01-P1)."""


class DuplicatePageNumber(ResultValidationError):
    """The same page number appears twice in one batch (E01-P1 uniqueness)."""


class RawTextTooLarge(ResultValidationError):
    """The raw text exceeds the caller-supplied per-page byte limit (E01-P7)."""


class ResultCountExceeded(ResultValidationError):
    """The batch exceeds the caller-supplied page-count limit (E01-P7)."""


def decode_raw_bytes(data: bytes | bytearray, *, encoding: str = "utf-8") -> str:
    """Strictly decode untrusted response bytes; undecodable bytes are a page failure.

    UTF-8 is the default because JSON payloads are UTF-8 by specification
    (RFC 8259); the parameter exists so a future reviewed contract can pin
    something else without changing this module.
    """
    try:
        return bytes(data).decode(encoding)
    except UnicodeDecodeError as exc:
        raise UndecodableResult(f"bytes are not decodable as {encoding}: {exc}") from exc


def validate_page_results(
    results: Iterable[PageResultInput],
    *,
    max_pages: int,
    max_raw_bytes_per_page: int,
) -> tuple[PageResultInput, ...]:
    """Validate a batch of page results and return a NEW page-sorted tuple.

    The input is never mutated (E01-P2: the raw model output is stored
    exactly as received; this function only reads). Checks: 1-based
    positive integer page numbers (``bool`` is rejected — it is an ``int``
    subclass), uniqueness within the batch, per-page UTF-8 byte size and
    total page count against the REQUIRED caller limits. Gaps are allowed
    (partial batches; the E02 aggregate policy is open).
    """
    if max_pages <= 0:
        raise ValueError("max_pages must be positive")
    if max_raw_bytes_per_page <= 0:
        raise ValueError("max_raw_bytes_per_page must be positive")

    seen: dict[int, PageResultInput] = {}
    for item in results:
        page_number = item.page_number
        if isinstance(page_number, bool) or not isinstance(page_number, int):
            raise InvalidPageNumber(f"page_number must be an int, got {type(page_number).__name__}")
        if page_number < 1:
            raise InvalidPageNumber(f"page_number is 1-based, got {page_number}")
        if page_number in seen:
            raise DuplicatePageNumber(f"page {page_number} appears more than once in the batch")
        if not isinstance(item.raw_text, str):
            raise ResultValidationError(
                f"page {page_number}: raw_text must be a str, got "
                f"{type(item.raw_text).__name__}"
            )
        if "\x00" in item.raw_text:
            # Valid UTF-8, but PostgreSQL text columns cannot store it. Without
            # this check the write fails and every retry repeats the failure.
            raise UndecodableResult(f"page {page_number}: raw_text contains a NUL character")
        if len(item.raw_text.encode("utf-8")) > max_raw_bytes_per_page:
            raise RawTextTooLarge(
                f"page {page_number}: raw_text is larger than the caller-supplied "
                f"limit of {max_raw_bytes_per_page} bytes"
            )
        seen[page_number] = item
        if len(seen) > max_pages:
            raise ResultCountExceeded(
                f"the batch exceeds the caller-supplied maximum of {max_pages} pages"
            )
    return tuple(seen[page] for page in sorted(seen))
