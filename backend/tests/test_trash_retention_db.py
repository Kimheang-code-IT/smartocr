"""Emptying the trash after the owner's number of days (DEC-34)."""

from __future__ import annotations

import pytest

from app.services import build_storage
from tests.api_client import Api, ok
from tests.ocr_helpers import DOCS, start, uow, upload
from worker.housekeeping import clean_once
from worker.settings import WorkerSettings


@pytest.fixture()
def owner(api: Api):
    return api.signup("owner@example.test")


def clean(api: Api, **settings) -> None:
    values = {"empty_trash": True, "cleanup_min_age_seconds": 0} | settings
    clean_once(uow(api), build_storage(api.app.state.settings), WorkerSettings(**values))


def trash(api: Api, client, item: dict, days: float) -> None:
    ok(client.post(f"{DOCS}/trash", json={"ids": [item["id"]]}), 204)
    for table in ("documents", "folders"):
        api.sql(
            f"UPDATE {table} SET trashed_at = trashed_at - make_interval(secs => :s) WHERE trashed_at > now() - interval '1 minute'",
            s=days * 86_400,
        )


def left(api: Api) -> list[str]:
    return [row[0] for row in api.sql("SELECT name FROM documents UNION ALL SELECT name FROM folders ORDER BY 1")]


def test_nothing_is_deleted_unless_it_is_switched_on(api, owner):
    assert WorkerSettings().empty_trash is False
    trash(api, owner, upload(owner), 1000)
    clean(api, empty_trash=False)
    assert left(api) == ["scan.png"]


def test_the_owners_days_decide_and_the_file_goes_too(api, owner):
    quick, default = api.signup("quick@example.test"), owner
    ok(quick.patch("/api/v1/me/preferences", json={"privacy": {"trashDays": 7}}))
    for client, who in ((quick, "quick"), (default, "default")):
        trash(api, client, upload(client, f"{who}-old.png"), 31)
        trash(api, client, upload(client, f"{who}-8-days.png"), 8)
        trash(api, client, upload(client, f"{who}-6-days.png"), 6)
        upload(client, f"{who}-in-use.png")
    clean(api)
    assert left(api) == ["default-6-days.png", "default-8-days.png", "default-in-use.png", "quick-6-days.png", "quick-in-use.png"]
    clean(api)
    assert api.sql("SELECT count(*) FROM object_deletions WHERE deleted_at IS NULL") == [(0,)]
    entries = ok(quick.get("/api/v1/workspace/audit-logs"))["items"]
    gone = [e for e in entries if e["action"] == "Delete"]
    assert {e["resource"] for e in gone} == {"quick-old.png", "quick-8-days.png"}
    assert gone[0]["actor_id"] is None and "after 7 days in the trash" in gone[0]["details"]


def test_a_folder_goes_after_its_content_and_restored_items_stay(api, owner):
    outer = ok(owner.post(f"{DOCS}/folders", json={"name": "Outer"}), 201)
    inner = ok(owner.post(f"{DOCS}/folders", json={"name": "Inner", "parent_id": outer["id"]}), 201)
    upload(owner, "deep.png", parent=inner["id"])
    saved = upload(owner, "saved.png", parent=outer["id"])
    trash(api, owner, outer, 40)
    ok(owner.post(f"{DOCS}/restore", json={"ids": [saved["id"]]}), 204)
    clean(api)
    assert left(api) == ["Outer", "saved.png"]
    clean(api)
    assert left(api) == ["saved.png"]
    assert owner.get(f"{DOCS}/{saved['id']}/content").status_code == 200


def test_a_document_with_a_waiting_job_is_left_alone(api, owner):
    document = upload(owner)
    start(owner, document)
    api.sql("UPDATE documents SET trashed_at = now() - interval '40 days'")
    clean(api)
    assert left(api) == ["scan.png"]


def test_one_round_deletes_at_most_one_batch(api, owner):
    for number in range(3):
        trash(api, owner, upload(owner, f"{number}.png"), 40)
    clean(api, cleanup_batch=2)
    assert len(left(api)) == 1
