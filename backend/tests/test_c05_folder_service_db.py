"""C05 database tests: folder management service.

Spec: docs/09-implementation/backend/ISO-repro-integration-2026-12-17.md §3.4
AI-written under DEC-28. Real migrations under the B04-R01 guard; synthetic
data. Reuses the synthetic demonstration fixture.
"""

from __future__ import annotations

import io
import uuid

import pytest

from app.modules.documents.folder_repository import FolderFilters
from app.modules.documents.folder_service import FolderMove, FolderService
from app.modules.documents.service import BatchPolicy, DocumentService
from app.modules.documents.upload_service import UploadRequest
from app.shared.context import ActorContext
from app.shared.errors import Conflict, PermissionDenied, ResourceNotFound, ValidationFailed
from app.shared.pagination import PageRequest
from tests.test_mvp_workflow_db import PDF, AllowAll, demo  # noqa: F401  (demo is a fixture)

pytestmark = pytest.mark.db


class DenyAll:
    """SYNTHETIC: refuses every action."""

    def authorize(self, actor, action, *, resource=None):
        raise PermissionDenied("synthetic denial")


def service(demo, authorizer=None, max_items=3) -> FolderService:
    return FolderService(
        uow_factory=demo.uow, authorizer=authorizer or AllowAll(), batch_policy=BatchPolicy(max_items)
    )


def documents(demo, authorizer=None) -> DocumentService:
    return DocumentService(
        uow_factory=demo.uow, authorizer=authorizer or AllowAll(), batch_policy=BatchPolicy(3)
    )


def page() -> PageRequest:
    return PageRequest(1, 10, 10)


def names(demo, actor=None) -> set[str]:
    items = service(demo).list_folders(actor or demo.actor, page(), FolderFilters()).items
    return {folder.name for folder in items}


def api_key_actor(demo) -> ActorContext:
    return ActorContext(
        account_id=demo.actor.account_id,
        user_id=None,
        role="member",
        auth_method="api_key",
        scopes=frozenset(),
        request_id="demo-api-key",
        api_key_id=uuid.uuid4(),
    )


def test_c05_folder_svc_db_01_create_at_root_and_under_parent(demo):
    root = service(demo).create_folder(demo.actor, name="  Invoices ")
    child = service(demo).create_folder(demo.actor, name="2026", parent_id=root.id)
    assert (root.name, root.parent_id, root.owner_user_id) == ("Invoices", None, demo.actor.user_id)
    assert (child.parent_id, child.account_id) == (root.id, demo.actor.account_id)
    listed = service(demo).list_folders(demo.actor, page(), FolderFilters(parent=None))
    assert [folder.id for folder in listed.items] == [root.id]


def test_c05_folder_svc_db_02_duplicate_name_is_conflict(demo):
    service(demo).create_folder(demo.actor, name="Invoices")
    with pytest.raises(Conflict):
        service(demo).create_folder(demo.actor, name="Invoices")
    with pytest.raises(ValidationFailed):
        service(demo).create_folder(demo.actor, name="   ")


def test_c05_folder_svc_db_03_foreign_parent_is_not_found(demo):
    foreign = service(demo).create_folder(demo.other_actor, name="Theirs")
    with pytest.raises(ResourceNotFound):
        service(demo).create_folder(demo.actor, name="Mine", parent_id=foreign.id)
    assert names(demo) == set()


def test_c05_folder_svc_db_04_api_key_actor_cannot_own_a_folder(demo):
    with pytest.raises(PermissionDenied) as refused:
        service(demo).create_folder(api_key_actor(demo), name="Keyed")
    assert refused.value.details["reason"] == "api_key_owner_undecided"
    assert names(demo) == set()


def test_c05_folder_svc_db_05_breadcrumb_is_root_to_folder(demo):
    root = service(demo).create_folder(demo.actor, name="Root")
    child = service(demo).create_folder(demo.actor, name="Child", parent_id=root.id)
    grandchild = service(demo).create_folder(demo.actor, name="Leaf", parent_id=child.id)
    path = service(demo).get_folder_path(demo.actor, grandchild.id)
    assert [folder.id for folder in path] == [root.id, child.id, grandchild.id]
    with pytest.raises(ResourceNotFound):
        service(demo).get_folder_path(demo.other_actor, grandchild.id)


def test_c05_folder_svc_db_06_move_into_descendant_is_refused(demo):
    parent = service(demo).create_folder(demo.actor, name="Parent")
    child = service(demo).create_folder(demo.actor, name="Child", parent_id=parent.id)
    with pytest.raises(Conflict) as refused:
        service(demo).move_folders(demo.actor, [FolderMove(parent.id, child.id)])
    assert refused.value.details["reason"] == "cycle"
    after = service(demo).list_folders(demo.actor, page(), FolderFilters())
    assert {folder.id: folder.parent_id for folder in after.items}[parent.id] is None


def test_c05_folder_svc_db_07_batch_move_with_one_bad_id_changes_nothing(demo):
    target = service(demo).create_folder(demo.actor, name="Target")
    first = service(demo).create_folder(demo.actor, name="First")
    second = service(demo).create_folder(demo.actor, name="Second")
    with pytest.raises(ResourceNotFound):
        service(demo).move_folders(
            demo.actor,
            [FolderMove(first.id, target.id), FolderMove(second.id, uuid.uuid4())],
        )
    listed = service(demo).list_folders(demo.actor, page(), FolderFilters())
    assert {folder.id: folder.parent_id for folder in listed.items}[first.id] is None
    with pytest.raises(ValidationFailed):
        service(demo).move_folders(demo.actor, [FolderMove(first.id, target.id)] * 2)


def test_c05_folder_svc_db_08_trash_and_restore_bring_documents_back(demo):
    folder = service(demo).create_folder(demo.actor, name="Invoices")
    child = service(demo).create_folder(demo.actor, name="2026", parent_id=folder.id)
    document = demo.uploads().upload(
        demo.actor, io.BytesIO(PDF), UploadRequest(name="a.pdf", folder_id=child.id)
    )
    trashed = service(demo).trash_folders(demo.actor, [folder.id])
    assert trashed[0].trashed_at is not None
    assert service(demo).list_folders(demo.actor, page(), FolderFilters()).total == 0
    trashed_document = documents(demo).get_document(
        demo.actor, document.id, include_trashed=True
    )
    assert trashed_document.trashed_at is not None
    restored = service(demo).restore_folders(demo.actor, [folder.id])
    assert restored[0].trashed_at is None
    assert names(demo) == {"Invoices", "2026"}
    assert documents(demo).get_document(demo.actor, document.id).trashed_at is None

    # Idempotent: trashing and restoring again yields the same state.
    assert service(demo).trash_folders(demo.actor, [folder.id])[0].trashed_at is not None
    assert service(demo).restore_folders(demo.actor, [folder.id])[0].trashed_at is None


def test_c05_folder_svc_db_09_restore_refused_while_parent_is_trashed(demo):
    parent = service(demo).create_folder(demo.actor, name="Parent")
    child = service(demo).create_folder(demo.actor, name="Child", parent_id=parent.id)
    service(demo).trash_folders(demo.actor, [parent.id])
    with pytest.raises(Conflict) as refused:
        service(demo).restore_folders(demo.actor, [child.id])
    assert refused.value.details["reason"] == "parent_trashed"
    assert names(demo) == set()
    # Restoring the parent brings back exactly the subtree trashed with it.
    service(demo).restore_folders(demo.actor, [parent.id])
    assert names(demo) == {"Parent", "Child"}


def test_c05_folder_svc_db_10_denied_action_writes_nothing(demo):
    with pytest.raises(PermissionDenied):
        service(demo, authorizer=DenyAll()).create_folder(demo.actor, name="Denied")
    assert names(demo) == set()


def test_c05_folder_svc_db_11_another_account_sees_nothing(demo):
    service(demo).create_folder(demo.actor, name="Mine")
    service(demo).create_folder(demo.other_actor, name="Theirs")
    assert names(demo) == {"Mine"}
    assert names(demo, demo.other_actor) == {"Theirs"}
    theirs = service(demo).list_folders(demo.other_actor, page(), FolderFilters()).items[0]
    with pytest.raises(ResourceNotFound):
        service(demo).rename_folder(demo.actor, theirs.id, name="Stolen")
    with pytest.raises(ResourceNotFound):
        service(demo).trash_folders(demo.actor, [theirs.id])
    assert names(demo, demo.other_actor) == {"Theirs"}
