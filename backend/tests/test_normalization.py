"""Unit tests for the E01 normalization mechanism (T-E01-01…03).

Pure functions; run WITHOUT a database (unit suite). Synthetic
combining-mark strings only: NO Khmer accuracy, tokenization or policy
claim is made or implied (D5/D9 open — the form is always caller-chosen).
"""

from __future__ import annotations

import unicodedata

import pytest

from app.modules.ocr.normalization import NORMAL_FORMS, NormalizedText, normalize_text

#: Synthetic Khmer text (consonant + coeng + vowel signs). Mechanism test
#: data only — no accuracy or policy claim.
_KHMER = "\u179a\u17d2\u1780\u17b6\u1784\u1798\u17c1\u1780"  # ស្កែត៍-style sequence
_LATIN_DECOMPOSED = "cafe\u0301"  # e + COMBINING ACUTE ACCENT


def test_composition_idempotence_and_determinism() -> None:
    """T-E01-01: NFC composes; re-normalizing is a no-op; runs are deterministic."""
    composed = normalize_text(_LATIN_DECOMPOSED, form="NFC", policy_version="v1-draft")
    assert composed.value == "caf\u00e9"  # precomposed e-acute
    assert composed.value != _LATIN_DECOMPOSED

    again = normalize_text(composed.value, form="NFC", policy_version="v1-draft")
    assert again.value == composed.value  # idempotent

    repeated = normalize_text(_LATIN_DECOMPOSED, form="NFC", policy_version="v1-draft")
    assert repeated == composed  # deterministic


def test_khmer_sample_is_unchanged_by_nfc_with_no_policy_claim() -> None:
    """T-E01-02: determinism on Khmer text; NFC-vs-NFKC stays OPEN (D5/D9).

    Khmer has no canonical compositions, so NFC returns the same code
    points here — this test proves the mechanism is deterministic on
    Khmer input, NOT that NFC is the right Khmer policy. That decision
    needs consented samples and stays with the D5/D9 review.
    """
    result = normalize_text(_KHMER, form="NFC", policy_version="v1-draft")
    assert result.value == _KHMER

    nfd = normalize_text(_KHMER, form="NFD", policy_version="v1-draft")
    assert nfd.value == unicodedata.normalize("NFD", _KHMER)
    assert nfd.value == result.value  # Khmer is canonically stable under both


def test_provenance_is_recorded_and_inputs_rejected() -> None:
    """T-E01-03: form and policy_version are recorded; bad/missing inputs rejected."""
    result = normalize_text("hello", form="NFKC", policy_version="2026-12-draft")
    assert isinstance(result, NormalizedText)
    assert result.normal_form == "NFKC"
    assert result.policy_version == "2026-12-draft"
    assert NORMAL_FORMS == {"NFC", "NFD", "NFKC", "NFKD"}

    with pytest.raises(ValueError, match="deliberately open"):
        normalize_text("hello", form="NFK CAB", policy_version="v1")  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="deliberately open"):
        normalize_text("hello", form="XXL", policy_version="v1")  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="policy_version"):
        normalize_text("hello", form="NFC", policy_version="  ")
    with pytest.raises(TypeError):
        normalize_text("hello", form="NFC")  # type: ignore[misc]


def test_raw_text_is_never_mutated() -> None:
    """T-E01-03b: the caller's raw value is untouched by normalization (E01-P2/P5)."""
    raw = _LATIN_DECOMPOSED
    normalize_text(raw, form="NFC", policy_version="v1-draft")
    assert raw == _LATIN_DECOMPOSED  # strings are immutable; the contract is explicit
