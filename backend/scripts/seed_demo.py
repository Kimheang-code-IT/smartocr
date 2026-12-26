"""Fill an empty development database with the demo accounts and documents.

Run from ``backend/`` after ``alembic upgrade head``::

    SEED_PASSWORD=<at least 8 characters> python -m scripts.seed_demo

It creates the frontend's demo people (all with ``SEED_PASSWORD``), three folders
and the sample files of ``frontend/public/demo``, and queues OCR for them. It
stops when the demo account exists, so it never changes existing data, and it
refuses to run outside development.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from sqlalchemy import func, select, update

from app.core.config import get_settings
from app.db.session import create_db_engine, create_session_factory
from app.db.uow import unit_of_work_factory
from app.modules.auth.context import RequestInfo
from app.modules.users.models import Account, User
from app.services import build_services

OWNER = ("Alex Chen", "demo@smartocr.local")
ADMIN = ("Platform Admin", "admin@smartocr.local")
#: name, email, role. The last one stays "invited", to show that state.
MEMBERS = (
    (*ADMIN, "member"),
    ("Sokha", "sokha@smartocr.local", "member"),
    ("Sophy", "sophy@smartocr.local", "viewer"),
    ("Dara", "dara@smartocr.local", "member"),
)
FOLDERS = ("Invoices", "Receipts", "Forms")
FILES = (("sample-invoice.pdf", "Invoices"), ("sample-receipt.png", "Receipts"), ("unreadable-scan.png", None))
SAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "public" / "demo"


def main() -> int:
    settings = get_settings()
    password = os.environ.get("SEED_PASSWORD", "")
    if settings.app_env != "development" or not settings.development_login:
        print("Demo data is for development only: set APP_ENV=development and DEVELOPMENT_LOGIN=true.", file=sys.stderr)
        return 2
    if len(password) < 8:
        print("Set SEED_PASSWORD to at least 8 characters.", file=sys.stderr)
        return 2

    engine = create_db_engine(settings.database_url)
    try:
        uow_factory = unit_of_work_factory(create_session_factory(engine))
        with uow_factory() as uow:
            if uow.session.scalar(select(User.id).where(func.lower(User.email) == OWNER[1])):
                print("The demo account exists already. Nothing was changed.")
                return 0
        seed(build_services(settings, uow_factory), uow_factory, password)
    finally:
        engine.dispose()
    print(f"Created {OWNER[1]} and {ADMIN[1]} with the password from SEED_PASSWORD.")
    return 0


def seed(services, uow_factory, password: str) -> None:
    request = RequestInfo(request_id="seed_demo", ip=None, device="Demo seed")
    _, owner = services.auth.signup(*OWNER, password, request)
    for name, email, role in MEMBERS:
        services.members.invite(owner, name=name, email=email, role=role, position=None)
    for name, email, _ in MEMBERS[:-1]:
        services.auth.signup(name, email, password, request)
    with uow_factory() as uow:
        # The only way to make the first platform administrator: there is no route for it.
        uow.session.execute(
            update(User)
            .where(User.email == ADMIN[1])
            .values(platform_role="super_admin", position="Platform administrator")
        )
        uow.session.execute(
            update(Account).where(Account.id == owner.actor().account_id).values(name="SmartOCR Demo workspace")
        )

    folders = {name: services.items.create_folder(owner, name=name, parent_id=None).id for name in FOLDERS}
    for name, folder in FILES:
        path = SAMPLES / name
        if not path.is_file():
            print(f"Skipped {name}: it is not in {SAMPLES}.", file=sys.stderr)
            continue
        with path.open("rb") as stream:
            document = services.items.upload(owner, stream, name=name, parent_id=folders.get(folder))
        services.jobs.start(owner, document.id, {}, request_key=None)


if __name__ == "__main__":
    sys.exit(main())
