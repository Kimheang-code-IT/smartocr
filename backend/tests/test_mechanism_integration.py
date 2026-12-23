"""Isolated composition check of the provisional mechanism modules (no database).

This module exercises the nine mechanism pieces TOGETHER, as they would run in
one request: intake inspection -> staged private storage -> injected persistence
commit -> job lifecycle -> untrusted page-result validation -> normalization.

It is a verification artifact, not a production interface. Every dependency is
either an already-implemented mechanism or a test double:

- storage is the in-memory ``StoragePort`` fake (C02.05), never R2;
- the "persistence" callback is a local dict, not a repository (B05 is blocked);
- documents are synthetic PNG headers built in this file, not real samples;
- normalization uses a caller-chosen form; no Khmer policy is asserted (D5/D9).

Deliberately out of scope: HTTP routes, database rows, claiming/leasing (D3),
R2, presigned URLs (Q12), staging prefixes (Q4) and any OCR model contract (D5).
"""

from __future__ import annotations

import hashlib
import io
import struct
import uuid

import pytest

from app.modules.ocr.lifecycle import (
    InvalidTransition,
    next_states,
    validate_transition,
)
from app.modules.ocr.normalization import normalize_text
from app.modules.ocr.results import (
    DuplicatePageNumber,
    InvalidPageNumber,
    PageResultInput,
    UndecodableResult,
    decode_raw_bytes,
    validate_page_results,
)
from app.shared.imaging import read_png_size
from app.shared.storage.integrity import ObjectIntegrityError, verify_stored_object
from app.shared.storage.keys import ObjectKeyScopeError, parse_object_key, require_object_key_scope
from app.shared.storage.memory import InMemoryStorage
from app.shared.storage.port import StorageUnavailableError
from app.shared.storage.upload import (
    CompensationFailedError,
    commit_staged_object,
    stage_document,
)

ACCOUNT_A = uuid.UUID("11111111-1111-1111-1111-111111111111")
ACCOUNT_B = uuid.UUID("22222222-2222-2222-2222-222222222222")
DOCUMENT_A = uuid.UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
DOCUMENT_B = uuid.UUID("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb")

#: Caller-supplied policy; no approved value exists (A02 Q3), so it lives here.
ALLOWED = {"image/png"}
MAX_BYTES = 1_048_576


def _synthetic_png(width: int = 1200, height: int = 800) -> bytes:
    """A minimal PNG header: signature + IHDR (no IDAT needed for these checks)."""
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    chunk = b"IHDR" + ihdr
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", len(ihdr)) + chunk + b"\x00\x00\x00\x00"


def test_synthetic_document_runs_upload_job_and_result_chain() -> None:
    """One synthetic document traverses every implemented mechanism in order."""
    png = _synthetic_png()
    storage = InMemoryStorage()
    persisted: dict[str, dict[str, object]] = {}

    # 1. Validate + stage (intake policy is the caller's, not a constant).
    staged = stage_document(
        storage,
        ACCOUNT_A,
        DOCUMENT_A,
        io.BytesIO(png),
        allowed_mime_types=ALLOWED,
        max_bytes=MAX_BYTES,
    )
    assert staged.content.detected_mime_type == "image/png"
    assert staged.content.size_bytes == len(png)
    assert staged.content.content_sha256 == hashlib.sha256(png).hexdigest()

    # 2. The key is opaque and round-trips to exactly this tenant/document.
    parts = parse_object_key(staged.key)
    assert (parts.account_id, parts.document_id) == (ACCOUNT_A, DOCUMENT_A)
    assert "invoice" not in staged.key and ".." not in staged.key

    # 3. Injected persistence commit: a dict stands in for the future B05 service.
    def commit() -> str:
        persisted["document"] = {
            "account_id": ACCOUNT_A,
            "document_id": DOCUMENT_A,
            "storage_key": staged.key,
            "size_bytes": staged.content.size_bytes,
            "content_sha256": staged.content.content_sha256,
        }
        return "document-row-1"

    assert commit_staged_object(storage, staged.key, commit) == "document-row-1"
    assert persisted["document"]["storage_key"] == staged.key

    # 4. Stored bytes are byte-identical to the uploaded bytes (C01-I3).
    with storage.get(staged.key) as stored:
        assert stored.read() == png

    # 5. Preprocessing reads page geometry from the same bytes.
    size = read_png_size(png)
    assert (size.width_px, size.height_px) == (1200, 800)

    # 6. Job lifecycle through the drafted transitions only.
    path = [(None, "pending"), ("pending", "queued"), ("queued", "processing"),
            ("processing", "completed")]
    triggers = [validate_transition(a, b).trigger for a, b in path]
    assert triggers == [
        "job_created",
        "submission_committed",
        "claim_acquired_lease",
        "worker_completed",
    ]
    assert next_states("completed") == frozenset()
    assert next_states("processing") == {"completed", "failed", "queued"}
    assert next_states("failed") == frozenset()

    # 7. Untrusted results: arrive out of order, validated, then normalized.
    raw_pages = {2: "សូមស្វាគមន៍ — total 12.50", 1: "Invoice 42"}
    incoming = [
        PageResultInput(page_number=n, raw_text=decode_raw_bytes(t.encode("utf-8")))
        for n, t in raw_pages.items()
    ]
    validated = validate_page_results(
        incoming, max_pages=10, max_raw_bytes_per_page=4096
    )
    assert [p.page_number for p in validated] == [1, 2]
    assert [p.raw_text for p in validated] == [raw_pages[1], raw_pages[2]]

    normalized = [
        normalize_text(p.raw_text, form="NFC", policy_version="synthetic-v1")
        for p in validated
    ]
    assert [n.value for n in normalized] == [raw_pages[1], raw_pages[2]]
    assert all(n.policy_version == "synthetic-v1" for n in normalized)

    # 8. Original content is preserved: the validated inputs still hold the
    #    model's exact strings, and the staged bytes were never rewritten.
    assert [p.raw_text for p in incoming] == [raw_pages[2], raw_pages[1]]
    with storage.get(staged.key) as stored_again:
        assert stored_again.read() == png


def test_persistence_callback_failure_removes_the_staged_object() -> None:
    """A failed commit must compensate storage and preserve the original error."""
    png = _synthetic_png()
    storage = InMemoryStorage()
    staged = stage_document(
        storage, ACCOUNT_A, DOCUMENT_A, io.BytesIO(png),
        allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
    )

    def failing_commit() -> None:
        raise RuntimeError("db write refused")

    with pytest.raises(RuntimeError, match="db write refused"):
        commit_staged_object(storage, staged.key, failing_commit)

    assert storage.snapshot() == {}
    assert storage.head(staged.key) is None


def test_storage_outage_prevents_any_commit() -> None:
    """A put outage aborts before persistence; the failure is typed."""
    png = _synthetic_png()

    def hook(operation: str) -> Exception | None:
        return RuntimeError("storage down") if operation == "put" else None

    storage = InMemoryStorage(failure_hook=hook)

    with pytest.raises(StorageUnavailableError):
        stage_document(
            storage, ACCOUNT_A, DOCUMENT_A, io.BytesIO(png),
            allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
        )
    assert storage.snapshot() == {}


def test_failed_compensation_reports_a_deletion_obligation() -> None:
    """Commit failure + delete failure must surface both errors and the key."""
    png = _synthetic_png()
    storage = InMemoryStorage(
        failure_hook=lambda op: RuntimeError("delete down") if op == "delete" else None
    )
    staged = stage_document(
        storage, ACCOUNT_A, DOCUMENT_A, io.BytesIO(png),
        allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
    )

    def failing_commit() -> None:
        raise RuntimeError("commit down")

    with pytest.raises(CompensationFailedError) as excinfo:
        commit_staged_object(storage, staged.key, failing_commit)

    error = excinfo.value
    assert error.obligation.key == staged.key
    assert error.obligation.reason == "commit_failed_delete_failed"
    assert isinstance(error.commit_error, RuntimeError)
    assert isinstance(error.delete_error, RuntimeError)
    # The orphan is still present: reconciliation owns it, not the request path.
    assert storage.head(staged.key) is not None


def test_invalid_transitions_and_results_are_rejected_at_the_boundary() -> None:
    """Undocumented lifecycle pairs and malformed results do not slip through."""
    for from_state, to_state in [("completed", "processing"), ("queued", "failed"),
                                 ("pending", "processing"), (None, "queued")]:
        with pytest.raises(InvalidTransition):
            validate_transition(from_state, to_state)

    with pytest.raises(DuplicatePageNumber):
        validate_page_results(
            [PageResultInput(1, "a"), PageResultInput(1, "b")],
            max_pages=2, max_raw_bytes_per_page=10,
        )
    with pytest.raises(InvalidPageNumber):
        validate_page_results(
            [PageResultInput(0, "a")], max_pages=2, max_raw_bytes_per_page=10
        )
    with pytest.raises(UndecodableResult):
        decode_raw_bytes(b"\xff\xfe")


def test_two_accounts_share_a_store_without_key_collision() -> None:
    """Tenant prefixing separates objects; it is not an authorization check."""
    png = _synthetic_png()
    storage = InMemoryStorage()
    a = stage_document(
        storage, ACCOUNT_A, DOCUMENT_A, io.BytesIO(png),
        allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
    )
    b = stage_document(
        storage, ACCOUNT_B, DOCUMENT_B, io.BytesIO(png),
        allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
    )
    assert a.key != b.key
    assert len(storage.snapshot()) == 2
    assert parse_object_key(a.key).document_id != parse_object_key(b.key).document_id

    storage.delete(a.key)
    assert storage.head(a.key) is None
    assert storage.head(b.key) is not None


def test_staged_object_verifies_and_detects_tampering() -> None:
    """C01-I3 across modules: the recorded size/hash match what storage holds."""
    png = _synthetic_png()
    storage = InMemoryStorage()
    staged = stage_document(
        storage, ACCOUNT_A, DOCUMENT_A, io.BytesIO(png),
        allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
    )

    result = verify_stored_object(
        storage,
        staged.key,
        expected_size=staged.content.size_bytes,
        expected_sha256=staged.content.content_sha256,
    )
    assert result.content_sha256 == staged.content.content_sha256

    # Simulate corruption/overwrite at the same key; the mismatch must be caught.
    storage.put(staged.key, io.BytesIO(b"tampered"), content_type="image/png")
    with pytest.raises(ObjectIntegrityError):
        verify_stored_object(
            storage,
            staged.key,
            expected_size=staged.content.size_bytes,
            expected_sha256=staged.content.content_sha256,
        )


def test_object_key_scope_is_enforced_for_a_staged_object() -> None:
    """F-INT-02 mechanism: account A cannot claim account B's object key."""
    png = _synthetic_png()
    storage = InMemoryStorage()
    staged = stage_document(
        storage, ACCOUNT_A, DOCUMENT_A, io.BytesIO(png),
        allowed_mime_types=ALLOWED, max_bytes=MAX_BYTES,
    )

    assert require_object_key_scope(staged.key, ACCOUNT_A).document_id == DOCUMENT_A
    with pytest.raises(ObjectKeyScopeError):
        require_object_key_scope(staged.key, ACCOUNT_B)
