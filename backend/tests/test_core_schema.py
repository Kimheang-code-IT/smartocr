"""B04 constraint tests for the provisional core slice.

Schema source: A03 / A04. These tests prove the database rejects the negative
cases the checklist requires; they do not prove the schema is approved.

Run against a disposable PostgreSQL (SMARTOCR_TEST_DATABASE_URL).
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import create_session_factory
from app.modules.documents.models import Document, DocumentPage, Folder
from app.modules.ocr.models import OcrJob, OcrJobAttempt, PageResult
from app.modules.users.models import Account, Membership, Role, User

pytestmark = pytest.mark.db


def _make_account(session: Session, tag: str) -> tuple[Account, User, Role]:
    account = Account(name=f"Account {tag}")
    user = User(
        oidc_subject=f"sub-{tag}",
        oidc_issuer="https://idp.example.test",
        email=f"{tag}@example.com",
        display_name=f"User {tag}",
    )
    session.add_all([account, user])
    session.flush()

    role = Role(account_id=account.id, key="owner", name="Owner")
    session.add(role)
    session.flush()
    session.add(Membership(user_id=user.id, account_id=account.id, role_id=role.id))
    session.flush()
    return account, user, role


def _make_document(
    session: Session,
    account: Account,
    user: User,
    *,
    name: str = "invoice.pdf",
    folder: Folder | None = None,
    size_bytes: int = 1024,
) -> Document:
    document = Document(
        account_id=account.id,
        owner_user_id=user.id,
        folder_id=folder.id if folder else None,
        name=name,
        mime_type="application/pdf",
        size_bytes=size_bytes,
        content_sha256="a" * 64,
        source="upload",
        storage_key=f"{account.id}/objects/{uuid.uuid4().hex}",
    )
    session.add(document)
    session.flush()
    return document


def _make_job(session: Session, account: Account, document: Document) -> OcrJob:
    job = OcrJob(
        account_id=account.id,
        document_id=document.id,
        idempotency_key=uuid.uuid4().hex,
    )
    session.add(job)
    session.flush()
    return job


def _make_attempt(
    session: Session, account: Account, job: OcrJob, *, attempt_number: int = 1
) -> OcrJobAttempt:
    attempt = OcrJobAttempt(
        job_id=job.id,
        account_id=account.id,
        attempt_number=attempt_number,
        worker_id="test-worker",
        lease_token=uuid.uuid4(),
    )
    session.add(attempt)
    session.flush()
    return attempt


@pytest.fixture()
def session(migrated_engine):
    factory = create_session_factory(migrated_engine)
    db = factory()
    try:
        yield db
    finally:
        db.rollback()
        db.close()


def test_root_document_name_is_unique_case_insensitively(session: Session) -> None:
    account, user, _ = _make_account(session, "alpha")
    _make_document(session, account, user, name="Invoice.pdf")

    with pytest.raises(IntegrityError):
        _make_document(session, account, user, name="invoice.PDF")


def test_same_name_allowed_in_different_folders(session: Session) -> None:
    account, user, _ = _make_account(session, "alpha")
    first = Folder(account_id=account.id, owner_user_id=user.id, name="2025")
    second = Folder(account_id=account.id, owner_user_id=user.id, name="2026")
    session.add_all([first, second])
    session.flush()

    _make_document(session, account, user, name="invoice.pdf", folder=first)
    _make_document(session, account, user, name="invoice.pdf", folder=second)

    count = session.execute(select(Document)).scalars().all()
    assert len(count) == 2


def test_email_uniqueness_is_case_insensitive(session: Session) -> None:
    _make_account(session, "alpha")

    with pytest.raises(IntegrityError):
        session.add(User(oidc_subject="other-sub", oidc_issuer="https://idp.example.test", email="ALPHA@example.com", display_name="Other"))
        session.flush()


def test_document_cannot_reference_another_accounts_folder(session: Session) -> None:
    account_a, user_a, _ = _make_account(session, "alpha")
    account_b, user_b, _ = _make_account(session, "beta")
    folder_b = Folder(account_id=account_b.id, owner_user_id=user_b.id, name="B-folder")
    session.add(folder_b)
    session.flush()

    with pytest.raises(IntegrityError):
        session.add(
            Document(
                account_id=account_a.id,
                owner_user_id=user_a.id,
                folder_id=folder_b.id,
                name="cross.pdf",
                mime_type="application/pdf",
                size_bytes=10,
                content_sha256="b" * 64,
                source="upload",
                storage_key=f"{account_a.id}/objects/cross",
            )
        )
        session.flush()


def test_job_cannot_reference_another_accounts_document(session: Session) -> None:
    account_a, user_a, _ = _make_account(session, "alpha")
    account_b, user_b, _ = _make_account(session, "beta")
    document_b = _make_document(session, account_b, user_b)

    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(
                account_id=account_a.id,
                document_id=document_b.id,
                idempotency_key=uuid.uuid4().hex,
            )
        )
        session.flush()


def test_duplicate_job_intent_is_rejected(session: Session) -> None:
    account, user, _ = _make_account(session, "alpha")
    document = _make_document(session, account, user)
    key = "same-intent"
    session.add(OcrJob(account_id=account.id, document_id=document.id, idempotency_key=key))
    session.flush()

    with pytest.raises(IntegrityError):
        session.add(OcrJob(account_id=account.id, document_id=document.id, idempotency_key=key))
        session.flush()


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("size_bytes", 0),
        ("review_state", "needs_review"),
        ("source", "email"),
        ("storage_key", "not-prefixed"),
    ],
)
def test_document_checks_reject_invalid_values(session: Session, field: str, value: object) -> None:
    account, user, _ = _make_account(session, "alpha")
    kwargs = dict(
        account_id=account.id,
        owner_user_id=user.id,
        name="invoice.pdf",
        mime_type="application/pdf",
        size_bytes=1024,
        content_sha256="c" * 64,
        source="upload",
        storage_key=f"{account.id}/objects/{uuid.uuid4().hex}",
    )
    kwargs[field] = value

    with pytest.raises(IntegrityError):
        session.add(Document(**kwargs))
        session.flush()


def test_job_checks_reject_invalid_status_and_partial_lease(session: Session) -> None:
    account, user, _ = _make_account(session, "alpha")
    document = _make_document(session, account, user)

    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(
                account_id=account.id,
                document_id=document.id,
                idempotency_key=uuid.uuid4().hex,
                status="needs_review",
            )
        )
        session.flush()
    session.rollback()

    # rollback detaches the seed objects; re-seed for the second case
    account, user, _ = _make_account(session, "alpha2")
    document = _make_document(session, account, user)
    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(
                account_id=account.id,
                document_id=document.id,
                idempotency_key=uuid.uuid4().hex,
                lease_owner="worker-1",
            )
        )
        session.flush()


def test_page_number_must_be_positive(session: Session) -> None:
    account, user, _ = _make_account(session, "alpha")
    document = _make_document(session, account, user)

    with pytest.raises(IntegrityError):
        session.add(
            DocumentPage(document_id=document.id, account_id=account.id, page_number=0)
        )
        session.flush()


def test_duplicate_page_result_is_rejected(session: Session) -> None:
    account, user, _ = _make_account(session, "alpha")
    document = _make_document(session, account, user)
    job = _make_job(session, account, document)
    _make_attempt(session, account, job)
    session.add(DocumentPage(document_id=document.id, account_id=account.id, page_number=1))
    session.flush()
    session.add(
        PageResult(
            job_id=job.id,
            account_id=account.id,
            document_id=document.id,
            page_number=1,
            attempt_number=1,
            raw_text="raw",
        )
    )
    session.flush()

    with pytest.raises(IntegrityError):
        session.add(
            PageResult(
                job_id=job.id,
                account_id=account.id,
                document_id=document.id,
                page_number=1,
                attempt_number=1,
                raw_text="raw again",
            )
        )
        session.flush()


def test_corrections_are_not_in_this_revision(session: Session) -> None:
    """Guard against scope creep: corrections/extracted_fields are deferred."""

    from sqlalchemy import inspect

    tables = set(inspect(session.get_bind()).get_table_names())
    assert "corrections" not in tables
    assert "extracted_fields" not in tables
