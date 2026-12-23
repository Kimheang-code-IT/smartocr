"""Unit tests for untrusted OCR page-result validation (T-RES-01…06).

Pure functions; run WITHOUT a database (unit suite). They enforce the
drafted E01 invariants (1-based unique pages, raw preserved, malformed =
failure) with caller-supplied limits only — no approved page/size policy
exists (E01-P7), and nothing is persisted (E02 gated).
"""

from __future__ import annotations

import pytest

from app.modules.ocr.results import (
    DuplicatePageNumber,
    InvalidPageNumber,
    PageResultInput,
    RawTextTooLarge,
    ResultCountExceeded,
    ResultValidationError,
    UndecodableResult,
    decode_raw_bytes,
    validate_page_results,
)

_KHMER = "\u179a\u17b6\u1780\u17d2\u179a\u17b6\u1784\u200b\u200b"  # synthetic; no accuracy claim


def _page(number: int, text: str = "page text") -> PageResultInput:
    return PageResultInput(page_number=number, raw_text=text)


def test_valid_batch_returns_new_sorted_tuple_and_never_mutates_input() -> None:
    """T-RES-01: order is normalized in a NEW tuple; the input list is untouched."""
    raw = [_page(3, "third"), _page(1, "first"), _page(2, "second")]
    original = list(raw)

    validated = validate_page_results(raw, max_pages=10, max_raw_bytes_per_page=1000)

    assert [p.page_number for p in validated] == [1, 2, 3]
    assert validated == (
        PageResultInput(1, "first"),
        PageResultInput(2, "second"),
        PageResultInput(3, "third"),
    )
    assert raw == original  # E01-P2: the caller's raw values are never altered
    assert validated is not tuple(raw)


def test_duplicate_page_numbers_are_rejected() -> None:
    """T-RES-02: the same page twice in one batch fails (E01-P1 uniqueness)."""
    with pytest.raises(DuplicatePageNumber, match="page 2 appears"):
        validate_page_results(
            [_page(2, "a"), _page(1, "b"), _page(2, "c")],
            max_pages=10,
            max_raw_bytes_per_page=1000,
        )


@pytest.mark.parametrize("bad_number", [0, -1, True, 2.0, "3"])
def test_page_numbers_must_be_positive_integers(bad_number: object) -> None:
    """T-RES-03: zero/negative/bool/float/str page numbers are rejected (1-based)."""
    with pytest.raises(InvalidPageNumber):
        validate_page_results(
            [PageResultInput(page_number=bad_number, raw_text="x")],  # type: ignore[arg-type]
            max_pages=10,
            max_raw_bytes_per_page=1000,
        )


def test_size_and_count_limits_are_enforced_and_required() -> None:
    """T-RES-04: per-page bytes and batch count are bounded by REQUIRED caller args."""
    with pytest.raises(RawTextTooLarge, match="caller-supplied"):
        validate_page_results(
            [_page(1, "a" * 100)], max_pages=10, max_raw_bytes_per_page=10
        )

    with pytest.raises(ResultCountExceeded, match="maximum of 2"):
        validate_page_results(
            [_page(1, "a"), _page(2, "b"), _page(3, "c")],
            max_pages=2,
            max_raw_bytes_per_page=100,
        )

    with pytest.raises(TypeError):
        validate_page_results([_page(1, "a")])  # type: ignore[misc]


def test_gaps_are_allowed_for_partial_batches() -> None:
    """T-RES-05: missing page numbers pass — the E02 aggregate policy stays open."""
    validated = validate_page_results(
        [_page(1, "ok"), _page(4, "also ok")], max_pages=10, max_raw_bytes_per_page=1000
    )
    assert [p.page_number for p in validated] == [1, 4]


def test_decode_is_strict_and_khmer_roundtrips() -> None:
    """T-RES-06: valid UTF-8 (incl. Khmer) decodes; malformed bytes are a page failure (E01-P8)."""
    assert decode_raw_bytes(_KHMER.encode("utf-8")) == _KHMER
    assert decode_raw_bytes(b"plain english") == "plain english"

    with pytest.raises(UndecodableResult, match="decodable"):
        decode_raw_bytes(b"\xff\xfe\xfa not utf-8")


def test_non_string_raw_text_is_rejected_with_a_typed_error() -> None:
    """Review fix: a non-str payload fails as a result-validation error, not AttributeError."""
    with pytest.raises(ResultValidationError, match="raw_text must be a str"):
        validate_page_results(
            [PageResultInput(1, b"bytes, not text")],  # type: ignore[arg-type]
            max_pages=2,
            max_raw_bytes_per_page=100,
        )
