"""B05-S4 database tests: folder repository on a real, disposable PostgreSQL.

Spec: docs/09-implementation/backend/B05-S4-folder-repository-2026-12-14.md
AI-written under DEC-20. Runs the real migrations (``migrated_engine``) under
the B04-R01 guard. All data is synthetic.
"""

from __future__ import annotations

import threading
import time
import uuid
from dataclasses import dataclass

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.folder_repository import (
    FolderFilters,
    NewFolder,
    SqlFolderRepository,
)
from app.modules.documents.repository import NewDocument, SqlDocumentRepository
from app.modules.users.models import Account, User
from tests.tenancy import make_member
from app.shared.context import Scope
from app.shared.errors import Conflict, PermissionDenied, ResourceNotFound, ValidationFailed
from app.shared.pagination import PageRequest

pytestmark = pytest.mark.db


@dataclass
class Tenant:
    scope: Scope
    user_id: uuid.UUID


@pytest.fixture()
def tenants(migrated_engine: Engine) -> tuple[Tenant, Tenant]:
    made = []
    with session_scope(create_session_factory(migrated_engine)) as session:
        for tag in ("a", "b"):
            account = Account(name=f"Account {tag}")
            user = User(oidc_subject=f"sub-{tag}", oidc_issuer="https://idp.example.test", email=f"{tag}@example.com", display_name=tag)
            session.add_all([account, user])
            session.flush()
            make_member(session, account.id, user.id)
            made.append(Tenant(Scope(account_id=account.id), user.id))
    return made[0], made[1]


def uow(engine: Engine) -> UnitOfWork:
    return UnitOfWork(create_session_factory(engine))


def mk(engine: Engine, tenant: Tenant, name: str, parent: uuid.UUID | None = None) -> uuid.UUID:
    with uow(engine) as w:
        return SqlFolderRepository(w.session).add(
            tenant.scope, NewFolder(owner_user_id=tenant.user_id, parent_id=parent, name=name)
        ).id


def mkdoc(engine: Engine, tenant: Tenant, name: str, folder: uuid.UUID | None) -> uuid.UUID:
    with uow(engine) as w:
        return SqlDocumentRepository(w.session).add(
            tenant.scope,
            NewDocument(
                owner_user_id=tenant.user_id,
                folder_id=folder,
                name=name,
                mime_type="application/pdf",
                size_bytes=10,
                content_sha256="b" * 64,
                source="upload",
                storage_key=f"{tenant.scope.account_id}/objects/{uuid.uuid4().hex}",
            ),
        ).id


def folder_state(engine: Engine, folder_id: uuid.UUID):
    with engine.connect() as c:
        return c.execute(
            text("SELECT parent_id, trashed_at FROM folders WHERE id = :i"), {"i": folder_id}
        ).one()


def doc_state(engine: Engine, document_id: uuid.UUID):
    with engine.connect() as c:
        return c.execute(
            text("SELECT trashed_at, version FROM documents WHERE id = :i"), {"i": document_id}
        ).one()


# -- add / get ----------------------------------------------------------------


def test_s4_db_01_add_root_and_child_take_the_account_from_the_scope(migrated_engine, tenants):
    a, _ = tenants
    root = mk(migrated_engine, a, "Invoices")
    child = mk(migrated_engine, a, "2026", root)
    with uow(migrated_engine) as w:
        record = SqlFolderRepository(w.session).get(a.scope, child)
    assert record.account_id == a.scope.account_id
    assert record.parent_id == root


def test_s4_db_02_parent_in_another_account_or_trashed_is_not_found(migrated_engine, tenants):
    a, b = tenants
    foreign = mk(migrated_engine, b, "B only")
    trashed = mk(migrated_engine, a, "Old")
    with uow(migrated_engine) as w:
        SqlFolderRepository(w.session).trash(a.scope, trashed)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        for parent in (foreign, trashed, uuid.uuid4()):
            with pytest.raises(ResourceNotFound) as info:
                repo.add(a.scope, NewFolder(owner_user_id=a.user_id, parent_id=parent, name="x"))
            assert info.value.resource == "folder"
        repo.add(a.scope, NewFolder(owner_user_id=a.user_id, parent_id=None, name="kept"))
    with uow(migrated_engine) as w:
        page = SqlFolderRepository(w.session).list(a.scope, PageRequest(1, 50, 100), FolderFilters())
    assert [f.name for f in page.items] == ["kept"]


def test_s4_db_03_duplicate_name_is_a_conflict_case_insensitively(migrated_engine, tenants):
    a, b = tenants
    root = mk(migrated_engine, a, "Invoices")
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        with pytest.raises(Conflict) as info:
            repo.add(a.scope, NewFolder(owner_user_id=a.user_id, parent_id=None, name="INVOICES"))
        assert info.value.details == {"field": "name"}
        # Same name is fine under another parent and in another account.
        repo.add(a.scope, NewFolder(owner_user_id=a.user_id, parent_id=root, name="Invoices"))
    mk(migrated_engine, b, "Invoices")


def test_s4_db_04_blank_name_is_a_validation_failure(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        with pytest.raises(ValidationFailed) as info:
            SqlFolderRepository(w.session).add(
                a.scope, NewFolder(owner_user_id=a.user_id, parent_id=None, name="   ")
            )
    assert info.value.details == {"constraint": "ck_folders_name_not_blank"}


def test_s4_db_05_get_is_tenant_scoped_and_hides_the_trash(migrated_engine, tenants):
    a, b = tenants
    folder = mk(migrated_engine, a, "Mine")
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        assert repo.get(b.scope, folder) is None
        assert repo.get(b.scope, folder, include_trashed=True) is None
        repo.trash(a.scope, folder)
        assert repo.get(a.scope, folder) is None
        assert repo.get(a.scope, folder, include_trashed=True) is not None


# -- list / path ---------------------------------------------------------------


def test_s4_db_10_list_filters_orders_by_name_and_pages_stably(migrated_engine, tenants):
    a, b = tenants
    root = mk(migrated_engine, a, "root")
    for name in ("delta", "Alpha", "charlie", "bravo", "echo"):
        mk(migrated_engine, a, name, root)
    mk(migrated_engine, b, "aaa-other-account", None)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        pages = [repo.list(a.scope, PageRequest(n, 2, 10), FolderFilters(parent=root)) for n in (1, 2, 3)]
        roots = repo.list(a.scope, PageRequest(1, 50, 100), FolderFilters(parent=None))
        everything = repo.list(a.scope, PageRequest(1, 50, 100), FolderFilters())
    names = [f.name for p in pages for f in p.items]
    assert names == ["Alpha", "bravo", "charlie", "delta", "echo"]
    assert [len(p.items) for p in pages] == [2, 2, 1] and pages[0].total == 5
    assert [f.name for f in roots.items] == ["root"]
    assert everything.total == 6  # never includes account B


def test_s4_db_11_path_runs_root_to_leaf_and_is_scoped(migrated_engine, tenants):
    a, b = tenants
    top = mk(migrated_engine, a, "top")
    mid = mk(migrated_engine, a, "mid", top)
    leaf = mk(migrated_engine, a, "leaf", mid)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        assert [f.name for f in repo.path(a.scope, leaf)] == ["top", "mid", "leaf"]
        assert [f.name for f in repo.path(a.scope, top)] == ["top"]
        assert repo.path(b.scope, leaf) is None
        assert repo.path(a.scope, uuid.uuid4()) is None


# -- rename ----------------------------------------------------------------------


def test_s4_db_20_rename_is_scoped_and_maps_name_clashes(migrated_engine, tenants):
    a, b = tenants
    first = mk(migrated_engine, a, "first")
    mk(migrated_engine, a, "second")
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        assert repo.rename(b.scope, first, name="stolen") is None
        with pytest.raises(Conflict):
            repo.rename(a.scope, first, name="SECOND")
        renamed = repo.rename(a.scope, first, name="renamed")
    assert renamed.name == "renamed"


# -- move -------------------------------------------------------------------------


def test_s4_db_30_move_into_itself_or_a_descendant_is_a_cycle(migrated_engine, tenants):
    a, _ = tenants
    top = mk(migrated_engine, a, "top")
    mid = mk(migrated_engine, a, "mid", top)
    leaf = mk(migrated_engine, a, "leaf", mid)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        for target in (top, mid, leaf):
            with pytest.raises(Conflict) as info:
                repo.move(a.scope, top, target_parent_id=target)
            assert info.value.details["reason"] == "cycle"
    assert folder_state(migrated_engine, top).parent_id is None


def test_s4_db_31_move_to_root_and_sideways(migrated_engine, tenants):
    a, _ = tenants
    left = mk(migrated_engine, a, "left")
    right = mk(migrated_engine, a, "right")
    child = mk(migrated_engine, a, "child", left)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        assert repo.move(a.scope, child, target_parent_id=right).parent_id == right
        assert repo.move(a.scope, child, target_parent_id=None).parent_id is None


def test_s4_db_32_move_rejects_foreign_trashed_or_missing_targets(migrated_engine, tenants):
    a, b = tenants
    moving = mk(migrated_engine, a, "moving")
    foreign = mk(migrated_engine, b, "foreign")
    gone = mk(migrated_engine, a, "gone")
    with uow(migrated_engine) as w:
        SqlFolderRepository(w.session).trash(a.scope, gone)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        for target in (foreign, gone, uuid.uuid4()):
            with pytest.raises(ResourceNotFound):
                repo.move(a.scope, moving, target_parent_id=target)
        # Moving someone else's folder, or a missing one, is "not found" (None).
        assert repo.move(b.scope, moving, target_parent_id=None) is None
        assert repo.move(a.scope, uuid.uuid4(), target_parent_id=None) is None
    assert folder_state(migrated_engine, moving).parent_id is None


def test_s4_db_33_move_name_clash_at_target_is_a_conflict(migrated_engine, tenants):
    a, _ = tenants
    target = mk(migrated_engine, a, "target")
    mk(migrated_engine, a, "Reports", target)
    moving = mk(migrated_engine, a, "reports")
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        with pytest.raises(Conflict) as info:
            repo.move(a.scope, moving, target_parent_id=target)
        assert info.value.details == {"field": "name"}
    assert folder_state(migrated_engine, moving).parent_id is None


def test_s4_db_34_move_to_the_current_parent_writes_nothing(migrated_engine, tenants):
    a, _ = tenants
    parent = mk(migrated_engine, a, "parent")
    child = mk(migrated_engine, a, "child", parent)
    with uow(migrated_engine) as w:
        before = SqlFolderRepository(w.session).get(a.scope, child)
    with uow(migrated_engine) as w:
        after = SqlFolderRepository(w.session).move(a.scope, child, target_parent_id=parent)
    assert after == before


def test_s4_db_35_concurrent_crossing_moves_cannot_create_a_cycle(migrated_engine, tenants):
    """Two real connections, four folders: X has child W, Z has child Y.
    T1 moves X under Y and keeps its transaction open; T2 moves Z under W.
    The two writes touch disjoint rows, so no row lock makes T2 wait. Without
    the account lock both cycle checks pass on their own snapshots and the
    tree ends up with the loop X -> Y -> Z -> W -> X. With the lock, T2 waits,
    then sees T1's committed move and refuses with a cycle.
    (A simpler A-under-B / B-under-A test was first used; the mutation check
    showed a row lock already serialized it, so it did not test the lock.)"""
    a, _ = tenants
    x = mk(migrated_engine, a, "X")
    w_ = mk(migrated_engine, a, "W", x)
    z = mk(migrated_engine, a, "Z")
    y = mk(migrated_engine, a, "Y", z)
    outcome: dict[str, object] = {}

    def second_writer() -> None:
        try:
            with uow(migrated_engine) as w:
                SqlFolderRepository(w.session).move(a.scope, z, target_parent_id=w_)
            outcome["result"] = "moved"
        except Conflict as error:
            outcome["result"] = error.details.get("reason")

    with uow(migrated_engine) as w:
        SqlFolderRepository(w.session).move(a.scope, x, target_parent_id=y)
        thread = threading.Thread(target=second_writer)
        thread.start()
        time.sleep(0.5)
        outcome["blocked_while_t1_open"] = thread.is_alive()
    thread.join(timeout=10)

    assert outcome["blocked_while_t1_open"] is True
    assert outcome["result"] == "cycle"
    assert folder_state(migrated_engine, x).parent_id == y
    assert folder_state(migrated_engine, z).parent_id is None


# -- trash / restore ----------------------------------------------------------------


def test_s4_db_40_trash_covers_the_subtree_with_one_stamp(migrated_engine, tenants):
    a, b = tenants
    top = mk(migrated_engine, a, "top")
    sub = mk(migrated_engine, a, "sub", top)
    sibling = mk(migrated_engine, a, "sibling")
    doc_top = mkdoc(migrated_engine, a, "t.pdf", top)
    doc_sub = mkdoc(migrated_engine, a, "s.pdf", sub)
    doc_elsewhere = mkdoc(migrated_engine, a, "e.pdf", sibling)
    with uow(migrated_engine) as w:
        assert SqlFolderRepository(w.session).trash(b.scope, top) is None  # other account
    with uow(migrated_engine) as w:
        trashed = SqlFolderRepository(w.session).trash(a.scope, top)
    stamp = trashed.trashed_at
    assert stamp is not None
    assert folder_state(migrated_engine, sub).trashed_at == stamp
    assert doc_state(migrated_engine, doc_top) == (stamp, 2)  # version bumped
    assert doc_state(migrated_engine, doc_sub) == (stamp, 2)
    assert doc_state(migrated_engine, doc_elsewhere) == (None, 1)
    assert folder_state(migrated_engine, sibling).trashed_at is None
    # The name is free again for a new active folder.
    mk(migrated_engine, a, "top")


def test_s4_db_41_trash_is_idempotent(migrated_engine, tenants):
    a, _ = tenants
    folder = mk(migrated_engine, a, "f")
    with uow(migrated_engine) as w:
        first = SqlFolderRepository(w.session).trash(a.scope, folder)
    with uow(migrated_engine) as w:
        again = SqlFolderRepository(w.session).trash(a.scope, folder)
    assert again == first


def test_s4_db_42_restore_brings_back_only_what_was_trashed_together(migrated_engine, tenants):
    a, _ = tenants
    top = mk(migrated_engine, a, "top")
    sub = mk(migrated_engine, a, "sub", top)
    kept_in_trash = mkdoc(migrated_engine, a, "earlier.pdf", sub)
    together = mkdoc(migrated_engine, a, "together.pdf", sub)
    with uow(migrated_engine) as w:  # trashed on its own first, separate transaction
        SqlDocumentRepository(w.session).trash(a.scope, kept_in_trash)
    with uow(migrated_engine) as w:
        SqlFolderRepository(w.session).trash(a.scope, top)
    with uow(migrated_engine) as w:
        restored = SqlFolderRepository(w.session).restore(a.scope, top)
    assert restored is not None and restored.trashed_at is None
    assert folder_state(migrated_engine, sub).trashed_at is None
    assert doc_state(migrated_engine, together).trashed_at is None
    assert doc_state(migrated_engine, kept_in_trash).trashed_at is not None
    with uow(migrated_engine) as w:  # idempotent
        assert SqlFolderRepository(w.session).restore(a.scope, top) == restored


def test_s4_db_43_restore_needs_an_active_parent(migrated_engine, tenants):
    a, _ = tenants
    top = mk(migrated_engine, a, "top")
    sub = mk(migrated_engine, a, "sub", top)
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        repo.trash(a.scope, top)
        with pytest.raises(Conflict) as info:
            repo.restore(a.scope, sub)
        assert info.value.details["reason"] == "parent_trashed"


def test_s4_db_44_restore_name_clash_restores_nothing(migrated_engine, tenants):
    a, _ = tenants
    top = mk(migrated_engine, a, "top")
    sub = mk(migrated_engine, a, "sub", top)
    doc = mkdoc(migrated_engine, a, "x.pdf", sub)
    with uow(migrated_engine) as w:
        SqlFolderRepository(w.session).trash(a.scope, top)
    mk(migrated_engine, a, "TOP")  # an active folder now holds the name
    with uow(migrated_engine) as w:
        repo = SqlFolderRepository(w.session)
        with pytest.raises(Conflict):
            repo.restore(a.scope, top)
        # SAVEPOINT: the unit of work is still usable after the refusal.
        repo.add(a.scope, NewFolder(owner_user_id=a.user_id, parent_id=None, name="after"))
    assert folder_state(migrated_engine, top).trashed_at is not None
    assert folder_state(migrated_engine, sub).trashed_at is not None
    assert doc_state(migrated_engine, doc).trashed_at is not None


def test_s4_db_45_rolled_back_unit_leaves_the_tree_unchanged(migrated_engine, tenants):
    """AC-B05-03: the repository never commits on its own."""
    a, _ = tenants
    folder = mk(migrated_engine, a, "f")
    with pytest.raises(RuntimeError):
        with uow(migrated_engine) as w:
            SqlFolderRepository(w.session).trash(a.scope, folder)
            raise RuntimeError("service failed after the trash")
    assert folder_state(migrated_engine, folder).trashed_at is None


def test_s4_db_46_folder_owner_must_be_an_active_member(migrated_engine, tenants):
    """R2: same rule as for documents."""
    a, b = tenants
    with uow(migrated_engine) as w:
        with pytest.raises(PermissionDenied):
            SqlFolderRepository(w.session).add(
                a.scope, NewFolder(owner_user_id=b.user_id, parent_id=None, name="x")
            )
