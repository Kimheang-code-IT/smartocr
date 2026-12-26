"""Dashboard, reports, activity, privacy and platform numbers (DEC-33)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from tests.api_client import Api, me, ok, reauth, refused
from tests.ocr_helpers import BROKEN_PNG, DOCS, JOBS, run_worker, start, upload


@pytest.fixture()
def owner(api: Api):
    return api.signup("owner@example.test")


def work(api: Api, client) -> dict[str, dict]:
    """One reviewed, one unreviewed, one failed and one untouched document."""
    documents = {
        "reviewed": upload(client, "reviewed.png"),
        "waiting": upload(client, "waiting.png"),
        "failed": upload(client, "failed.png", BROKEN_PNG),
        "new": upload(client, "new.png"),
    }
    for name in ("reviewed", "waiting", "failed"):
        start(client, documents[name])
    run_worker(api)
    url = f"{DOCS}/{documents['reviewed']['id']}/extraction"
    ok(client.put(url, json={"fields": {"page_1": "checked"}, "mark_reviewed": True}))
    return documents


def today() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def test_dashboard_and_report_count_the_same_jobs(api, owner):
    work(api, owner)
    api.sql("UPDATE documents SET category = 'invoice' WHERE name = 'new.png'")
    board = ok(owner.get("/api/v1/reports/dashboard"))
    assert (board["total_files"], board["completed_jobs"], board["needs_review"], board["failed_jobs"], board["processing_now"]) == (
        4, 1, 1, 1, 0
    )
    assert {row["category"]: row["count"] for row in board["category_counts"]} == {
        "invoice": 1, "receipt": 0, "form": 0, "report": 0, "other": 3
    }
    first = (datetime.now(timezone.utc).date() - timedelta(days=2)).isoformat()
    report = ok(owner.get("/api/v1/reports", params={"from": first, "to": today()}))
    totals = report["totals"]
    assert (totals["jobs_submitted"], totals["jobs_completed"], totals["needs_review"], totals["jobs_failed"]) == (
        3, 1, 1, 1
    )
    assert totals["completion_rate"] == 67 and totals["documents"] == 4
    assert [day["submitted"] for day in report["by_day"]] == [0, 0, 3]
    assert len(report["processing_time_sample_ms"]) == 2
    refused(owner.get("/api/v1/reports", params={"from": today(), "to": "2020-01-01"}), 422, "validation")
    refused(owner.get("/api/v1/reports"), 422, "validation")


def test_activity_shows_what_happened_newest_first(api, owner):
    documents = work(api, owner)
    feed = ok(owner.get("/api/v1/activity", params={"page_size": 50}))["items"]
    assert feed[0]["type"] == "extraction_saved" and feed[0]["document_id"] == documents["reviewed"]["id"]
    kinds = [item["type"] for item in feed]
    assert kinds.count("document_uploaded") == 4 and kinds.count("ocr_started") == 3
    assert kinds.count("ocr_completed") == 2 and kinds.count("ocr_failed") == 1
    assert [item["at"] for item in feed] == sorted((item["at"] for item in feed), reverse=True)


def test_another_workspace_has_its_own_numbers(api, owner):
    work(api, owner)
    stranger = api.signup("stranger@example.test")
    assert ok(stranger.get("/api/v1/reports/dashboard"))["total_files"] == 0
    assert ok(stranger.get("/api/v1/activity"))["total"] == 0
    report = ok(stranger.get("/api/v1/reports", params={"from": today(), "to": today()}))
    assert report["totals"]["documents"] == 0 and report["totals"]["completion_rate"] == 0


# -- privacy --------------------------------------------------------------------------


def test_export_contains_only_own_data(api, owner):
    colleague = api.member(owner, "colleague@example.test", "member")
    mine, theirs = upload(owner, "mine.png"), upload(colleague, "theirs.png")
    start(owner, mine)
    start(colleague, theirs)
    data = ok(owner.get("/api/v1/me/export"))
    assert [document["name"] for document in data["documents"]] == ["mine.png"]
    assert len(data["ocr_jobs"]) == 1 and data["profile"]["email"] == "owner@example.test"
    assert "theirs" not in str(data) and "colleague" not in str(data) and "scrypt" not in str(data)


def test_clearing_history_and_documents_needs_the_password(api, owner):
    documents = work(api, owner)
    colleague = api.member(owner, "colleague@example.test", "member")
    upload(colleague, "theirs.png")
    for url in ("/api/v1/me/ocr-history", "/api/v1/me/documents"):
        refused(owner.delete(url), 401, "reauth_required")
    assert ok(owner.delete("/api/v1/me/ocr-history", headers=reauth(owner))) == {"removed": 3}
    cleared = ok(owner.get(f"{DOCS}/{documents['waiting']['id']}"))
    assert cleared["ocr_status"] == "not_processed" and "extracted_text" not in cleared

    start(owner, documents["new"])
    refused(owner.delete("/api/v1/me/documents", headers=reauth(owner)), 409, "document_busy")
    run_worker(api)
    assert ok(owner.delete("/api/v1/me/documents", headers=reauth(owner))) == {"removed": 4}
    assert [item["name"] for item in ok(owner.get(DOCS))["items"]] == ["theirs.png"]
    assert api.sql("SELECT count(*) FROM object_deletions")[0][0] == 4


# -- platform administration --------------------------------------------------------------


def test_platform_numbers_without_document_names(api, owner):
    work(api, owner)
    admin = api.signup("admin@example.test")
    for url in ("overview", "workspaces", "usage", "system/health"):
        refused(admin.get(f"/api/v1/admin/{url}"), 403, "forbidden")
    api.sql("UPDATE users SET platform_role = 'admin' WHERE email = 'admin@example.test'")

    overview = ok(admin.get("/api/v1/admin/overview"))
    assert overview["users"] == {"total": 2, "active": 2, "suspended": 0, "admins": 1}
    assert overview["documents"] == 4 and overview["storage_bytes"] > 0
    assert overview["ocr"] == {"total": 3, "completed": 2, "failed": 1, "in_flight": 0, "pages": 2}
    assert len(overview["jobs_by_day"]) == 14
    assert overview["jobs_by_day"][-1] == {"date": today(), "completed": 2, "failed": 1, "pages": 2}

    spaces = ok(admin.get("/api/v1/admin/workspaces"))
    busy = next(space for space in spaces["items"] if space["documents"])
    assert spaces["total"] == 2 and busy["ocr_jobs"] == 3 and busy["member_count"] == 1
    assert busy["owners"][0]["email"] == "owner@example.test"

    usage = ok(admin.get("/api/v1/admin/usage", params={"days": 7}))
    assert len(usage["by_day"]) == 7 and usage["totals"]["ocr_jobs"] == 3
    assert usage["by_user"][0]["email"] == "owner@example.test" and usage["by_user"][0]["pages"] == 2

    health = ok(admin.get("/api/v1/admin/system/health"))
    assert health["jobs"] == {"queued": 0, "processing": 0, "failed": 1, "completed": 2}
    assert len(health["recent_failures"]) == 1 and "could not be read" in health["recent_failures"][0]["error"]
    assert ".png" not in str(overview) + str(spaces) + str(usage) + str(health)


def test_suspending_a_person_revokes_their_keys(api, owner):
    ok(owner.post("/api/v1/keys", json={"label": "Server"}), 201)
    admin = api.signup("admin@example.test")
    api.sql("UPDATE users SET platform_role = 'super_admin' WHERE email = 'admin@example.test'")
    ok(admin.put(f"/api/v1/admin/users/{me(owner)['id']}/status", json={"status": "suspended"}))
    assert api.sql("SELECT count(*) FROM api_keys WHERE revoked_at IS NULL")[0][0] == 0


def test_viewers_see_reports_and_jobs(api, owner):
    work(api, owner)
    viewer = api.member(owner, "viewer@example.test", "viewer")
    assert ok(viewer.get("/api/v1/reports/dashboard"))["total_files"] == 4
    assert ok(viewer.get(JOBS))["total"] == 3
