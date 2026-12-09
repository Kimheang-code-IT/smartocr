"""Deterministic, versioned text normalization for OCR results (E01, PROVISIONAL).

Mechanism only: applies a CALLER-CHOSEN Unicode normal form and records the
choice as provenance (E01-P3/P4/P5). The actual Khmer policy — NFC vs
NFKC — is an open research question that requires testing consented Khmer
samples (D5/D9) and is deliberately NOT decided here: ``form`` has no
default and no module-level recommendation. Raw text is never mutated or
replaced: normalization always returns a separate, versioned value
(E01-P2/P5 — raw is stored once, untouched; ``normalized_text`` is a
separate nullable column in the provisional draft).
"""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass

#: The normal forms ``unicodedata.normalize`` supports. A capability list,
#: NOT a policy recommendation.
NORMAL_FORMS: frozenset[str] = frozenset({"NFC", "NFD", "NFKC", "NFKD"})


@dataclass(frozen=True, slots=True)
class NormalizedText:
    """A normalized value plus the provenance of HOW it was produced."""

    value: str
    normal_form: str
    policy_version: str


def normalize_text(text: str, *, form: str, policy_version: str) -> NormalizedText:
    """Apply the caller-chosen normal form and return the versioned result.

    ``form`` is required with no default (the Khmer NFC-vs-NFKC question is
    open, D5/D9); ``policy_version`` is required and non-empty
    (E01-P4/P5: normalization is an explicit, versioned operation — the
    value records which policy produced the text, e.g. for
    ``page_results.unicode_policy``). The input is never modified.
    """
    if form not in NORMAL_FORMS:
        raise ValueError(
            f"form must be one of {sorted(NORMAL_FORMS)}; "
            "the Khmer normalization policy is deliberately open (D5/D9)"
        )
    if not isinstance(policy_version, str) or not policy_version.strip():
        raise ValueError(
            "policy_version is required and must be a non-empty string "
            "(E01-P4: normalization is a versioned operation)"
        )
    return NormalizedText(
        value=unicodedata.normalize(form, text),
        normal_form=form,
        policy_version=policy_version,
    )
