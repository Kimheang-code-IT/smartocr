"""D05 static guard: the attempt recorder must not contain claim logic (D3 open).

AI-written under DEC-23.
"""

from __future__ import annotations

from pathlib import Path

from app.modules.ocr import attempts

SOURCE = Path(attempts.__file__).read_text(encoding="utf-8")


def test_d05_static_01_no_claiming_or_lease_issuing_before_d3():
    assert "skip_locked" not in SOURCE.lower()
    assert 'status="processing"' not in SOURCE  # entering processing is D01-T3, the claim
    assert "lease_expires_at=func" not in SOURCE  # issuing or renewing a lease
