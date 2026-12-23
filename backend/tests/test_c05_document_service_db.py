"""C05 database tests: document management service (list/get/rename/trash/restore).

Spec: docs/09-implementation/backend/MVP-workflow-demo-2026-12-15.md
AI-written under DEC-25. Real migrations under the B04-R01 guard; synthetic
data. Reuses the synthetic demonstration fixture.
"""

from __future__ import annotations

import io
import uuid

import pytest

from app.modules.documents.repository import DocumentFilters
from app.modules.documents.service import BatchPolicy, DocumentService
from app.modules.documents.upload_service import UploadRequest
from app.shared.errors import Conflict, PermissionDenied, ResourceNotFound, ValidationFailed
from app.shared.pagination import PageRequest
from tests.test_mvp_workflow_db import PDF, AllowAll, demo  # noqa: F401  (demo is a fixture)

pytestmark = pytest.mark.db


class DenyOne:
    def __init__(self, denied: uuid.UUID):
        self.denied = denied

    def authorize(self, actor, action, *, resource=None):
        if resource == self.denied:
            raise PermissionDenied("synthetic denial")


def service(demo, authorizer=None, max_items=3) -> DocumentService:
    return DocumentService(
        uow_factory=demo.uow, authorizer=authorizer or AllowAll(), batch_policy=BatchPolicy(max_items)
    )


def upload(demo, name):
    return demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name=name))


def is_trashed(demo, document_id) -> bool:
    return service(demo).get_document(demo.actor, document_id, include_trashed=True).trashed_at is not None


def test_c05_svc_db_01_list_and_get_are_scoped(demo):
    a, b = upload(demo, "a.pdf"), upload(demo, "b.pdf")
    page = service(demo).list_documents(demo.actor, PageRequest(1, 1, 10), DocumentFilters())
    assert page.total == 2 and len(page.items) == 1
    assert service(demo).get_document(demo.actor, a.id).name == "a.pdf"
    with pytest.raises(ResourceNotFound):
        service(demo).get_document(demo.other_actor, a.id)
    other = service(demo).list_documents(demo.other_actor, PageRequest(1, 10, 10), DocumentFilters())
    assert other.total == 0 and b.id not in {d.id for d in other.items}


def test_c05_svc_db_02_rename_checks_name_version_and_account(demo):
    a = upload(demo, "a.pdf")
    renamed = service(demo).rename_document(demo.actor, a.id, name="  invoice.pdf ", expected_version=a.version)
    assert (renamed.name, renamed.version) == ("invoice.pdf", a.version + 1)
    with pytest.raises(Conflict):  # stale version: someone else changed it
        service(demo).rename_document(demo.actor, a.id, name="x.pdf", expected_version=a.version)
    with pytest.raises(ValidationFailed):
        service(demo).rename_document(demo.actor, a.id, name="   ", expected_version=renamed.version)
    with pytest.raises(ResourceNotFound):
        service(demo).rename_document(demo.other_actor, a.id, name="x.pdf", expected_version=renamed.version)


def test_c05_svc_db_03_trash_is_all_or_nothing(demo):
    a, b = upload(demo, "a.pdf"), upload(demo, "b.pdf")
    with pytest.raises(ResourceNotFound):
        service(demo).trash_documents(demo.actor, [a.id, uuid.uuid4()])
    assert not is_trashed(demo, a.id)
    trashed = service(demo).trash_documents(demo.actor, [a.id, b.id, a.id])  # duplicate ignored
    assert [d.id for d in trashed] == [a.id, b.id] and all(d.trashed_at for d in trashed)
    again = service(demo).trash_documents(demo.actor, [a.id])  # idempotent per item
    assert again[0].version == trashed[0].version
    listed = service(demo).list_documents(demo.actor, PageRequest(1, 10, 10), DocumentFilters(trashed=True))
    assert listed.total == 2


def test_c05_svc_db_04_another_accounts_id_in_a_batch_rolls_back_the_batch(demo):
    mine = upload(demo, "mine.pdf")
    other_doc = demo.uploads().upload(demo.other_actor, io.BytesIO(PDF), UploadRequest(name="theirs.pdf"))
    with pytest.raises(ResourceNotFound):
        service(demo).trash_documents(demo.actor, [mine.id, other_doc.id])
    assert not is_trashed(demo, mine.id)
    assert service(demo).get_document(demo.other_actor, other_doc.id).trashed_at is None


def test_c05_svc_db_05_restore_conflict_rolls_back_the_whole_batch(demo):
    a, b = upload(demo, "a.pdf"), upload(demo, "b.pdf")
    service(demo).trash_documents(demo.actor, [a.id, b.id])
    upload(demo, "b.pdf")  # an active document now holds b's name
    with pytest.raises(Conflict):
        service(demo).restore_documents(demo.actor, [a.id, b.id])
    assert is_trashed(demo, a.id) and is_trashed(demo, b.id)
    restored = service(demo).restore_documents(demo.actor, [a.id])
    assert restored[0].trashed_at is None


def test_c05_svc_db_06_batch_input_and_authorization_are_checked_before_any_write(demo):
    a, b = upload(demo, "a.pdf"), upload(demo, "b.pdf")
    with pytest.raises(ValidationFailed):
        service(demo).trash_documents(demo.actor, [])
    with pytest.raises(ValidationFailed):
        service(demo, max_items=1).trash_documents(demo.actor, [a.id, b.id])
    with pytest.raises(PermissionDenied):
        service(demo, authorizer=DenyOne(b.id)).trash_documents(demo.actor, [a.id, b.id])
    assert not is_trashed(demo, a.id) and not is_trashed(demo, b.id)


def test_c05_svc_db_07_batch_policy_has_no_silent_default():
    with pytest.raises(ValueError):
        BatchPolicy(0)
