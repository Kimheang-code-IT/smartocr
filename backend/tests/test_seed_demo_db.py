"""The demo data script (DEC-33)."""

from __future__ import annotations

from app.db.session import create_session_factory
from app.db.uow import unit_of_work_factory
from scripts import seed_demo
from tests.api_client import Api, ok
from tests.ocr_helpers import PDF, PNG, run_worker


def test_seed_creates_the_demo_accounts_and_documents(api: Api, tmp_path, monkeypatch):
    for name, _ in seed_demo.FILES:
        (tmp_path / name).write_bytes(PDF if name.endswith("pdf") else PNG)
    monkeypatch.setattr(seed_demo, "SAMPLES", tmp_path)
    seed_demo.seed(api.app.state.services, unit_of_work_factory(create_session_factory(api.engine)), "a-test-password")
    for email in ("demo@smartocr.local", "admin@smartocr.local"):
        login = api.browser()
        ok(login.post("/api/v1/auth/login", json={"email": email, "password": "a-test-password"}))
        if email.startswith("admin"):
            assert ok(login.get("/api/v1/admin/overview"))["workspaces"] == 1
    owner = api.browser()
    ok(owner.post("/api/v1/auth/login", json={"email": "demo@smartocr.local", "password": "a-test-password"}))
    members = {m["email"].split("@")[0]: (m["role"], m["status"]) for m in ok(owner.get("/api/v1/workspace/members"))["items"]}
    assert members["sophy"] == ("viewer", "active") and members["dara"] == ("member", "invited")
    found = ok(owner.get("/api/v1/documents/search"))
    assert len(found) == 3 and run_worker(api) == 3
