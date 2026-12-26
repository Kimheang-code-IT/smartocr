"""B05-S3 database tests: document repository on a real, disposable PostgreSQL.

Spec: docs/09-implementation/backend/B05-S3-document-repository-2026-12-14.md
AI-written under DEC-20. Runs the real migrations (``migrated_engine``) under
the B04-R01 guard. All data is synthetic.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.models import Folder
from app.modules.documents.repository import (
    ALL_FOLDERS,
    DocumentFilters,
    NewDocument,
    SqlDocumentRepository,
)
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
    folder_id: uuid.UUID


@pytest.fixture()
def tenants(migrated_engine: Engine) -> tuple[Tenant, Tenant]:
    """Two accounts (A, B), each with a user and one folder, committed."""
    made = []
    with session_scope(create_session_factory(migrated_engine)) as session:
        for tag in ("a", "b"):
            account = Account(name=f"Account {tag}")
            user = User(oidc_subject=f"sub-{tag}", oidc_issuer="https://idp.example.test", email=f"{tag}@example.com", display_name=tag)
            session.add_all([account, user])
            session.flush()
            make_member(session, account.id, user.id)
            folder = Folder(account_id=account.id, owner_user_id=user.id, name="Invoices")
            session.add(folder)
            session.flush()
            made.append(Tenant(Scope(account_id=account.id), user.id, folder.id))
    return made[0], made[1]


def new_doc(tenant: Tenant, name: str = "invoice.pdf", **overrides) -> NewDocument:
    values = dict(
        owner_user_id=tenant.user_id,
        folder_id=None,
        name=name,
        mime_type="application/pdf",
        size_bytes=1024,
        content_sha256="a" * 64,
        source="upload",
        storage_key=f"{tenant.scope.account_id}/objects/{uuid.uuid4().hex}",
    )
    values.update(overrides)
    return NewDocument(**values)


def uow(engine: Engine) -> UnitOfWork:
    return UnitOfWork(create_session_factory(engine))


# -- add --------------------------------------------------------------------


def test_s3_db_01_add_takes_the_account_from_the_scope(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        record = SqlDocumentRepository(w.session).add(a.scope, new_doc(a))
    assert record.account_id == a.scope.account_id
    assert record.version == 1
    assert record.review_state == "not_required"
    assert record.trashed_at is None
    assert record.created_at is not None and record.updated_at is not None


def test_s3_db_02_another_accounts_folder_is_not_found_and_uow_survives(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        with pytest.raises(ResourceNotFound) as info:
            repo.add(a.scope, new_doc(a, folder_id=b.folder_id))
        assert info.value.resource == "folder"
        # The savepoint undid only the failed insert; the unit of work goes on.
        kept = repo.add(a.scope, new_doc(a, name="kept.pdf"))
    with uow(migrated_engine) as w:
        assert SqlDocumentRepository(w.session).get(a.scope, kept.id) is not None


def test_s3_db_03_duplicate_name_is_a_conflict_case_insensitively(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        repo.add(a.scope, new_doc(a, "Report.pdf"))
        with pytest.raises(Conflict) as info:
            repo.add(a.scope, new_doc(a, "report.PDF"))
        assert info.value.details["field"] == "name"
        # Same name is fine in another folder and in another account.
        repo.add(a.scope, new_doc(a, "Report.pdf", folder_id=a.folder_id))
        repo.add(b.scope, new_doc(b, "Report.pdf"))


def test_s3_db_04_storage_key_of_another_account_is_rejected(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        with pytest.raises(ValidationFailed) as info:
            SqlDocumentRepository(w.session).add(
                a.scope, new_doc(a, storage_key=f"{b.scope.account_id}/objects/x")
            )
    assert info.value.details["constraint"] == "ck_documents_storage_key_prefix"


@pytest.mark.parametrize(
    "overrides, constraint",
    [
        ({"name": "   "}, "ck_documents_name_not_blank"),
        ({"size_bytes": 0}, "ck_documents_size_positive"),
        ({"source": "email"}, "ck_documents_source"),
    ],
)
def test_s3_db_05_check_violations_become_validation_failed(
    migrated_engine, tenants, overrides, constraint
):
    a, _ = tenants
    with uow(migrated_engine) as w:
        with pytest.raises(ValidationFailed) as info:
            SqlDocumentRepository(w.session).add(a.scope, new_doc(a, **overrides))
    assert info.value.details["constraint"] == constraint


def test_s3_db_06_unmapped_integrity_errors_are_not_translated(
    migrated_engine, tenants, monkeypatch
):
    """Unmapped constraint violations are bugs and must stay loud. Since R2
    an unknown owner is refused earlier by the membership check (test 45), so
    that check is disabled here to keep exercising the re-raise branch with
    the owner foreign-key violation."""
    import app.modules.documents.repository as repository_module

    monkeypatch.setattr(repository_module, "require_active_member", lambda *args: None)
    a, _ = tenants
    with pytest.raises(IntegrityError):
        with uow(migrated_engine) as w:
            SqlDocumentRepository(w.session).add(a.scope, new_doc(a, owner_user_id=uuid.uuid4()))


def test_s3_db_07_repository_does_not_commit(migrated_engine, tenants):
    """AC-B05-03 on the real database: a rolled-back unit leaves no row."""
    a, _ = tenants
    with pytest.raises(RuntimeError):
        with uow(migrated_engine) as w:
            SqlDocumentRepository(w.session).add(a.scope, new_doc(a))
            raise RuntimeError("service failed after the add")
    with migrated_engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM documents")).scalar_one() == 0


def test_s3_db_08_trashed_folder_is_not_a_valid_target(migrated_engine, tenants):
    """F-S4-01 regression: the composite FK only proves the folder exists in the
    account; it says nothing about the trash. Adding into a trashed folder
    must look exactly like adding into a missing one."""
    a, _ = tenants
    with migrated_engine.begin() as connection:
        connection.execute(
            text("UPDATE folders SET trashed_at = now() WHERE id = :id"), {"id": a.folder_id}
        )
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        with pytest.raises(ResourceNotFound) as info:
            repo.add(a.scope, new_doc(a, folder_id=a.folder_id))
        assert info.value.resource == "folder"
        repo.add(a.scope, new_doc(a, name="root.pdf"))  # the unit of work goes on
    with migrated_engine.connect() as connection:
        names = connection.execute(text("SELECT name FROM documents")).scalars().all()
    assert names == ["root.pdf"]


# -- get --------------------------------------------------------------------


def test_s3_db_10_get_is_tenant_scoped(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        assert repo.get(a.scope, doc.id) == doc
        assert repo.get(b.scope, doc.id) is None  # other account: same as missing
        assert repo.get(a.scope, uuid.uuid4()) is None


def test_s3_db_11_trashed_documents_are_hidden_unless_requested(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        repo.trash(a.scope, doc.id)
        assert repo.get(a.scope, doc.id) is None
        assert repo.get(a.scope, doc.id, include_trashed=True).trashed_at is not None


# -- list -------------------------------------------------------------------


def test_s3_db_20_list_never_returns_another_accounts_rows(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        for i in range(3):
            repo.add(a.scope, new_doc(a, f"a{i}.pdf"))
        for i in range(4):
            repo.add(b.scope, new_doc(b, f"b{i}.pdf"))
        page = repo.list(a.scope, PageRequest(1, 50, 100), DocumentFilters())
    assert page.total == 3
    assert {r.account_id for r in page.items} == {a.scope.account_id}


def test_s3_db_21_folder_and_trash_filters(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        root = repo.add(a.scope, new_doc(a, "root.pdf"))
        inside = repo.add(a.scope, new_doc(a, "inside.pdf", folder_id=a.folder_id))
        gone = repo.add(a.scope, new_doc(a, "gone.pdf"))
        repo.trash(a.scope, gone.id)
        request = PageRequest(1, 50, 100)

        def ids(filters):
            return {r.id for r in repo.list(a.scope, request, filters).items}

        assert ids(DocumentFilters()) == {root.id, inside.id}
        assert ids(DocumentFilters(folder=ALL_FOLDERS)) == {root.id, inside.id}
        assert ids(DocumentFilters(folder=None)) == {root.id}
        assert ids(DocumentFilters(folder=a.folder_id)) == {inside.id}
        assert ids(DocumentFilters(trashed=True)) == {gone.id}


def test_s3_db_22_pages_are_stable_complete_and_non_overlapping(migrated_engine, tenants):
    """All rows share one now() timestamp here, so the id tiebreaker decides."""
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        created = {repo.add(a.scope, new_doc(a, f"d{i:02}.pdf")).id for i in range(7)}
        pages = [repo.list(a.scope, PageRequest(n, 3, 10), DocumentFilters()) for n in (1, 2, 3)]
        again = repo.list(a.scope, PageRequest(1, 3, 10), DocumentFilters())
    seen = [r.id for p in pages for r in p.items]
    assert [len(p.items) for p in pages] == [3, 3, 1]
    assert len(seen) == len(set(seen)) == 7 and set(seen) == created
    assert all(p.total == 7 and p.total_pages == 3 for p in pages)
    assert [r.id for r in again.items] == [r.id for r in pages[0].items]


def test_s3_db_23_newest_change_comes_first(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        older = SqlDocumentRepository(w.session).add(a.scope, new_doc(a, "older.pdf"))
    with uow(migrated_engine) as w:  # a later transaction, so a later now()
        newer = SqlDocumentRepository(w.session).add(a.scope, new_doc(a, "newer.pdf"))
    with uow(migrated_engine) as w:
        page = SqlDocumentRepository(w.session).list(a.scope, PageRequest(1, 10, 10), DocumentFilters())
    assert [r.id for r in page.items] == [newer.id, older.id]


# -- rename -----------------------------------------------------------------


def test_s3_db_30_rename_bumps_the_version(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        renamed = repo.rename(a.scope, doc.id, name="renamed.pdf", expected_version=1)
    assert (renamed.name, renamed.version) == ("renamed.pdf", 2)


def test_s3_db_31_stale_version_is_a_conflict_and_changes_nothing(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        repo.rename(a.scope, doc.id, name="first.pdf", expected_version=1)
        with pytest.raises(Conflict) as info:
            repo.rename(a.scope, doc.id, name="second.pdf", expected_version=1)
        assert info.value.details["field"] == "version"
        assert repo.get(a.scope, doc.id).name == "first.pdf"


def test_s3_db_32_rename_outside_the_account_or_in_trash_is_none(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        assert repo.rename(b.scope, doc.id, name="stolen.pdf", expected_version=1) is None
        assert repo.get(a.scope, doc.id).name == "invoice.pdf"
        repo.trash(a.scope, doc.id)
        assert repo.rename(a.scope, doc.id, name="x.pdf", expected_version=2) is None


def test_s3_db_33_rename_to_an_existing_name_is_a_conflict(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        repo.add(a.scope, new_doc(a, "taken.pdf"))
        doc = repo.add(a.scope, new_doc(a, "free.pdf"))
        with pytest.raises(Conflict):
            repo.rename(a.scope, doc.id, name="TAKEN.pdf", expected_version=1)


def test_s3_db_34_lost_update_is_refused_across_transactions(migrated_engine, tenants):
    """Two editors both loaded version 1. The first commits; the second, still
    holding version 1, must get Conflict. The two transactions run one after
    the other here, not truly in parallel (see the record's limitations)."""
    a, _ = tenants
    with uow(migrated_engine) as w:
        doc = SqlDocumentRepository(w.session).add(a.scope, new_doc(a))
    with uow(migrated_engine) as w:
        SqlDocumentRepository(w.session).rename(a.scope, doc.id, name="one.pdf", expected_version=1)
    with pytest.raises(Conflict):
        with uow(migrated_engine) as w:
            SqlDocumentRepository(w.session).rename(a.scope, doc.id, name="two.pdf", expected_version=1)
    with uow(migrated_engine) as w:
        assert SqlDocumentRepository(w.session).get(a.scope, doc.id).name == "one.pdf"


# -- trash / restore ----------------------------------------------------------


def test_s3_db_40_trash_is_idempotent_and_frees_the_name(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a, "same.pdf"))
        first = repo.trash(a.scope, doc.id)
        second = repo.trash(a.scope, doc.id)
        assert first.trashed_at is not None and first.version == 2
        assert second.version == 2  # unchanged by the repeat
        repo.add(a.scope, new_doc(a, "same.pdf"))  # name is free again


def test_s3_db_41_restore_conflicts_when_the_name_was_reused(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a, "same.pdf"))
        repo.trash(a.scope, doc.id)
        repo.add(a.scope, new_doc(a, "same.pdf"))
        with pytest.raises(Conflict):
            repo.restore(a.scope, doc.id)
        assert repo.get(a.scope, doc.id, include_trashed=True).trashed_at is not None


def test_s3_db_42_restore_is_idempotent(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        repo.trash(a.scope, doc.id)
        restored = repo.restore(a.scope, doc.id)
        again = repo.restore(a.scope, doc.id)
    assert restored.trashed_at is None and restored.version == 3
    assert again.version == 3


def test_s3_db_43_trash_and_restore_respect_the_account(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        doc = repo.add(a.scope, new_doc(a))
        assert repo.trash(b.scope, doc.id) is None
        assert repo.get(a.scope, doc.id).trashed_at is None
        repo.trash(a.scope, doc.id)
        assert repo.restore(b.scope, doc.id) is None
        assert repo.get(a.scope, doc.id, include_trashed=True).trashed_at is not None


def test_s3_db_44_restore_into_a_trashed_folder_is_refused(migrated_engine, tenants):
    """F-S4-02 regression: restoring a document whose folder is still in the
    trash would leave an active document inside a trashed folder. It is a
    Conflict (restore the folder first), like a folder restore under a
    trashed parent in S4; the document stays in the trash."""
    a, _ = tenants
    with uow(migrated_engine) as w:
        doc = SqlDocumentRepository(w.session).add(a.scope, new_doc(a, folder_id=a.folder_id))
    with uow(migrated_engine) as w:
        SqlDocumentRepository(w.session).trash(a.scope, doc.id)
    with migrated_engine.begin() as connection:
        connection.execute(
            text("UPDATE folders SET trashed_at = now() WHERE id = :id"), {"id": a.folder_id}
        )
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        with pytest.raises(Conflict) as info:
            repo.restore(a.scope, doc.id)
        assert info.value.details == {"field": "folder_id", "reason": "parent_trashed"}
        assert repo.get(a.scope, doc.id, include_trashed=True).trashed_at is not None


def test_s3_db_09_service_may_preallocate_the_document_id(migrated_engine, tenants):
    """R1 (2026-12-15 review): the upload saga builds the storage key from the
    document id BEFORE the insert (C03 key format), so the row must be able
    to use that id. Without a supplied id the repository still generates one."""
    a, _ = tenants
    chosen = uuid.uuid4()
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        record = repo.add(a.scope, new_doc(a, id=chosen))
        generated = repo.add(a.scope, new_doc(a, name="other.pdf"))
    assert record.id == chosen
    assert isinstance(generated.id, uuid.UUID) and generated.id != chosen


def test_s3_db_45_owner_must_be_an_active_member_of_the_account(migrated_engine, tenants):
    """R2 (2026-12-15 review): an authenticated user id does not prove
    membership of the TARGET account. User B (member of account B only) cannot
    own a document in account A, and a disabled member cannot either."""
    a, b = tenants
    with session_scope(create_session_factory(migrated_engine)) as session:
        disabled = User(oidc_subject="sub-disabled", oidc_issuer="https://idp.example.test", email="d@example.com", display_name="d")
        session.add(disabled)
        session.flush()
        make_member(session, a.scope.account_id, disabled.id, status="disabled")
        disabled_id = disabled.id
    with uow(migrated_engine) as w:
        repo = SqlDocumentRepository(w.session)
        for owner in (b.user_id, disabled_id, uuid.uuid4()):
            with pytest.raises(PermissionDenied) as info:
                repo.add(a.scope, new_doc(a, owner_user_id=owner))
            assert info.value.details == {"field": "owner_user_id", "reason": "not_an_active_member"}
        repo.add(a.scope, new_doc(a, name="mine.pdf"))  # a real member still can
    with migrated_engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM documents")).scalar_one() == 1
