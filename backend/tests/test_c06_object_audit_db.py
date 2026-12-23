"""C06 database tests: dry-run audit of document objects against metadata.

Spec: docs/09-implementation/backend/E02-results-reports-lifecycle-2026-12-15.md
AI-written under DEC-24. Real migrations under the B04-R01 guard; synthetic
documents in the in-memory storage fake.
"""

from __future__ import annotations

import io

import pytest
from sqlalchemy import text

from app.modules.documents.object_audit import ObjectFinding, audit_document_objects
from app.modules.documents.repository import SqlDocumentRepository
from app.modules.documents.upload_service import DocumentUploadService, IntakePolicy, UploadRequest
from app.shared.context import Scope
from tests.test_d05_attempt_recording_db import PDF, AllowAll, world  # noqa: F401  (world is a fixture)

pytestmark = pytest.mark.db


def upload(world, name: str, payload: bytes = PDF):
    service = DocumentUploadService(
        uow_factory=world.uow,
        storage=world.storage,
        authorizer=AllowAll(),
        policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096),
        obligation_sink=lambda obligation: pytest.fail("unexpected obligation"),
    )
    return service.upload(world.actor, io.BytesIO(payload), UploadRequest(name=name))


def audit(world, *, scope=None, page_size=2, verify_content=False):
    return audit_document_objects(
        scope or world.actor.scope(),
        storage=world.storage,
        uow_factory=world.uow,
        page_size=page_size,
        verify_content=verify_content,
    )


def replace_object(world, key: str, payload: bytes, content_type: str = "application/pdf") -> None:
    world.storage.put(key, io.BytesIO(payload), content_type=content_type)


def test_c06_db_01_a_healthy_account_has_no_findings(world):
    upload(world, "b.pdf")
    upload(world, "c.pdf")
    for verify in (False, True):
        report = audit(world, verify_content=verify)
        assert (report.documents_checked, report.findings, report.complete) == (3, (), True)


def test_c06_db_02_each_kind_of_mismatch_is_reported(world):
    missing = upload(world, "missing.pdf")
    short = upload(world, "short.pdf")
    retyped = upload(world, "retyped.pdf")
    tampered = upload(world, "tampered.pdf")
    trashed = upload(world, "trashed.pdf")
    world.storage.delete(missing.storage_key)
    replace_object(world, short.storage_key, PDF[:-1])
    replace_object(world, retyped.storage_key, PDF, content_type="image/png")
    replace_object(world, tampered.storage_key, PDF[:-1] + b"!")  # same size, different bytes
    with world.uow() as w:
        SqlDocumentRepository(w.session).trash(world.actor.scope(), trashed.id)
    world.storage.delete(trashed.storage_key)

    expected = {
        ObjectFinding(missing.id, "missing", False),
        ObjectFinding(short.id, "size_mismatch", False),
        ObjectFinding(retyped.id, "type_mismatch", False),
        ObjectFinding(trashed.id, "missing", True),
    }
    quick = audit(world)
    assert set(quick.findings) == expected and quick.documents_checked == 6 and quick.complete
    deep = audit(world, verify_content=True)
    assert set(deep.findings) == expected | {ObjectFinding(tampered.id, "checksum_mismatch", False)}


def test_c06_db_03_a_malformed_key_is_reported_not_fetched(world):
    with world.engine.begin() as c:
        c.execute(text("UPDATE documents SET storage_key = account_id::text || '/not-a-key' WHERE id=:d"),
                  {"d": world.document_id})
    assert audit(world).findings == (ObjectFinding(world.document_id, "foreign_key", False),)


def test_c06_db_04_keyset_paging_checks_every_document_exactly_once(world):
    ids = {world.document_id} | {upload(world, f"d{i}.pdf").id for i in range(4)}
    seen: list = []
    original_head = world.storage.head

    def counting_head(key):
        seen.append(key)
        return original_head(key)

    world.storage.head = counting_head
    report = audit(world, page_size=1)
    assert report.documents_checked == 5 and report.complete
    assert len(seen) == len(set(seen)) == 5
    with world.uow() as w:
        keys = {SqlDocumentRepository(w.session).get(world.actor.scope(), i).storage_key for i in ids}
    assert set(seen) == keys


def test_c06_db_05_an_outage_stops_the_audit_and_is_never_reported_as_missing(world):
    for i in range(3):
        upload(world, f"d{i}.pdf")
    calls = {"n": 0}

    def flaky(operation):
        if operation == "head":
            calls["n"] += 1
            if calls["n"] > 2:
                return ConnectionError("synthetic outage")
        return None

    world.storage._failure_hook = flaky
    report = audit(world, page_size=10)
    assert report.complete is False and report.documents_checked == 2 and report.findings == ()


def test_c06_db_06_the_audit_is_scoped_and_writes_nothing(world):
    upload(world, "b.pdf")
    before_objects = world.storage.snapshot()
    with world.engine.connect() as c:
        before_rows = c.execute(text("SELECT id, version, updated_at FROM documents ORDER BY id")).all()
    world.storage.delete(world.storage_key)
    before_objects.pop(world.storage_key)
    other = audit(world, scope=Scope(world.other_account))
    assert (other.documents_checked, other.findings, other.complete) == (0, (), True)
    assert len(audit(world, verify_content=True).findings) == 1
    assert world.storage.snapshot() == before_objects
    with world.engine.connect() as c:
        assert c.execute(text("SELECT id, version, updated_at FROM documents ORDER BY id")).all() == before_rows
