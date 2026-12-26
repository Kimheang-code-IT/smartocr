"""Folders, documents and OCR through the HTTP API, on real PostgreSQL (DEC-33)."""

from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.services import build_storage
from tests.api_client import Api, me, ok, refused
from tests.ocr_helpers import (
    BROKEN_PNG, DOCS, JOBS, PDF, PNG, run_worker, send_file, send_job, start, uow, upload,
)
from worker.development import LABEL
from worker.housekeeping import clean_once
from worker.settings import WorkerSettings


FOLDERS = "/api/v1/folders"


@pytest.fixture()
def owner(api: Api):
    return api.signup("owner@example.test", name="Olive Owner")


def folder(client, name, parent=None):
    return ok(client.post(FOLDERS, json={"name": name, "parent_id": parent}), 201)


def names(client, **params):
    return [item["name"] for item in ok(client.get(DOCS, params=params))["items"]]


def act(client, action, *items, status=204, **extra):
    response = client.post(f"{DOCS}/{action}", json={"ids": [item["id"] for item in items], **extra})
    assert response.status_code == status, response.text
    return response


# -- upload and content -----------------------------------------------------------


def test_upload_stores_the_file_and_detects_its_type(api, owner):
    document = upload(owner, "លិខិត 1.png")
    assert document["mime_type"] == "image/png" and document["size_bytes"] == len(PNG)
    assert document["ocr_status"] == "not_processed" and document["category"] == "other"
    content = owner.get(document["preview_url"])
    assert content.content == PNG and content.headers["content-type"] == "image/png"
    assert "%E1%9E%9B" in content.headers["content-disposition"]


@pytest.mark.parametrize(
    "data, status, code",
    [(b"<html>", 415, "unsupported_type"), (b"", 422, "empty"), (PNG + b"x" * (20 * 1024 * 1024), 413, "too_large")],
)
def test_upload_refuses_other_files(api, owner, data, status, code):
    refused(send_file(owner, "a.png", data), status, code)
    assert api.sql("SELECT count(*) FROM documents")[0][0] == 0
    assert not [path for path in api.storage_dir.rglob("*") if path.is_file()]


def test_the_same_file_again_gets_a_number(api, owner):
    inside = folder(owner, "Invoices")
    for expected in ("scan.png", "scan (2).png", "scan (3).png"):
        assert upload(owner, "scan.png")["name"] == expected
    assert upload(owner, "SCAN.png")["name"] == "SCAN (4).png"
    assert upload(owner, "scan.png", parent=inside["id"])["name"] == "scan.png"
    long = "x" * 230 + ".png"
    assert upload(owner, long)["name"] == long


def test_uploads_at_the_same_moment_all_succeed(api, owner):
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda _: send_file(owner, "scan.png"), range(4)))
    assert sorted(ok(answer, 201)["name"] for answer in answers) == [
        "scan (2).png", "scan (3).png", "scan (4).png", "scan.png"
    ]
    assert len([path for path in api.storage_dir.rglob("*") if path.is_file()]) == 8  # bytes + type


def test_other_files_are_stored_but_not_read_by_ocr(api, owner):
    sheet = upload(owner, "list.csv", b"name,total\nA,2")
    page = upload(owner, "page.html", b"<script>alert(1)</script>")
    assert (sheet["mime_type"], sheet["ocr_status"]) == ("text/csv", "not_processed")
    refused(send_file(owner, "book.xlsx", b"not a workbook"), 415, "unsupported_type")
    refused(send_job(owner, sheet["id"]), 415, "unsupported_type")

    content = api.browser().get(page["preview_url"])  # as the preview does, without a cookie
    assert content.content == b"<script>alert(1)</script>"
    assert content.headers["content-disposition"].startswith("attachment")
    assert content.headers["content-security-policy"].startswith("sandbox")
    assert content.headers["x-content-type-options"] == "nosniff"
    assert "content-security-policy" not in owner.get(f"{DOCS}/{upload(owner, 'a.pdf', PDF)['id']}/content").headers

    assert names(owner, type="spreadsheet") == ["list.csv"]
    assert names(owner, type="text") == ["page.html"]
    assert names(owner, type="pdf") == ["a.pdf"]
    copy = ok(owner.post(f"{DOCS}/{sheet['id']}/copy", json={}), 201)
    assert (copy["name"], copy["mime_type"]) == ("list (copy).csv", "text/csv")


def test_a_refused_name_leaves_no_file_behind(api, owner):
    upload(owner, "scan.png")
    refused(send_file(owner, "  "), 422, "validation")
    assert len([path for path in api.storage_dir.rglob("*") if path.is_file()]) == 2  # bytes + type


# -- browsing ----------------------------------------------------------------------


def test_browser_lists_sorts_filters_and_pages(api, owner):
    inside = folder(owner, "Invoices")
    upload(owner, "b.png")
    upload(owner, "a.pdf", PDF)
    upload(owner, "hidden_100%.png", parent=inside["id"])
    assert names(owner) == ["Invoices", "a.pdf", "b.png"]
    assert names(owner, sort_direction="desc") == ["Invoices", "b.png", "a.pdf"]
    assert names(owner, sort_by="sizeBytes") == ["Invoices", *(["b.png", "a.pdf"] if len(PNG) < len(PDF) else ["a.pdf", "b.png"])]
    assert names(owner, type="pdf") == ["a.pdf"] and names(owner, type="folder") == ["Invoices"]
    assert names(owner, parent_id=inside["id"]) == ["hidden_100%.png"]
    assert names(owner, search="A.P") == ["a.pdf"] and names(owner, search="%") == ["hidden_100%.png"]
    assert names(owner, ocr_status="not_processed") == ["a.pdf", "b.png"]
    assert names(owner, modified_to="2020-01-01") == []
    page = ok(owner.get(DOCS, params={"page": 9, "page_size": 2}))
    assert page["page"] == 2 and page["total"] == 3 and len(page["items"]) == 1
    found = ok(owner.get(f"{DOCS}/search", params={"q": "100%"}))
    assert [item["name"] for item in found["items"]] == ["hidden_100%.png"]
    assert ok(owner.get(f"{DOCS}/search"))["total"] == 3  # files only
    assert [f["name"] for f in ok(owner.get(FOLDERS))["items"]] == ["Invoices"]
    refused(owner.get(DOCS, params={"sort_by": "owner"}), 422, "validation")


def test_folder_path_and_moves(api, owner):
    top = folder(owner, "Top")
    child = folder(owner, "Child", top["id"])
    document = upload(owner)
    act(owner, "move", document, target_folder_id=child["id"])
    assert ok(owner.get(f"{DOCS}/{document['id']}"))["parent_id"] == child["id"]
    path = ok(owner.get(f"{FOLDERS}/{child['id']}/path"))
    assert [item["name"] for item in path] == ["Top", "Child"]
    refused(act(owner, "move", top, target_folder_id=child["id"], status=409), 409, "cycle")
    # All or nothing: the document stays where it is when the folder cannot move.
    refused(act(owner, "move", document, top, target_folder_id=top["id"], status=409), 409, "cycle")
    assert names(owner, parent_id=child["id"]) == ["scan.png"]
    refused(act(owner, "move", document, target_folder_id=str(uuid.uuid4()), status=404), 404, "not_found")


def test_rename_checks_the_version(api, owner):
    document = upload(owner)
    url = f"{DOCS}/{document['id']}"
    assert ok(owner.patch(url, json={"name": " new.png ", "version": 1}))["name"] == "new.png"
    refused(owner.patch(url, json={"name": "x.png", "version": 1}), 409, "stale_version")
    ok(owner.patch(url, json={"name": "y.png"}))
    other = folder(owner, "One")
    folder(owner, "Two")
    refused(owner.patch(f"{DOCS}/{other['id']}", json={"name": "two"}), 409, "name_conflict")


def test_copies_get_their_own_file_and_name(api, owner):
    document = upload(owner, "scan.v1.png")
    first = ok(owner.post(f"{DOCS}/{document['id']}/copy", json={}), 201)
    second = ok(owner.post(f"{DOCS}/{document['id']}/copy", json={}), 201)
    assert [first["name"], second["name"]] == ["scan.v1 (copy).png", "scan.v1 (copy 2).png"]
    assert owner.get(first["preview_url"]).content == PNG
    keys = {row[0] for row in api.sql("SELECT storage_key FROM documents")}
    assert len(keys) == 3
    refused(
        owner.post(f"{DOCS}/{folder(owner, 'F')['id']}/copy", json={}), 422, "folder_copy_unsupported"
    )


# -- trash -------------------------------------------------------------------------


def test_trash_restore_and_delete_for_good(api, owner):
    box = folder(owner, "Box")
    inside, loose = upload(owner, "in.png", parent=box["id"]), upload(owner, "loose.png")
    act(owner, "trash", box, loose)
    assert names(owner) == []
    assert names(owner, include_trashed=True) == ["Box", "loose.png"]  # "in.png" shows inside its folder
    assert names(owner, include_trashed=True, parent_id=box["id"]) == ["in.png"]
    assert ok(owner.get(f"{FOLDERS}/{box['id']}/path"))[0]["trashed_at"]
    refused(owner.patch(f"{DOCS}/{loose['id']}", json={"name": "x"}), 409, "document_trashed")

    act(owner, "restore", inside)  # its folder is still in the trash
    assert names(owner) == ["in.png"]
    act(owner, "restore", box)
    assert names(owner) == ["Box", "in.png"]

    refused(act(owner, "delete-forever", inside, status=409), 409, "not_in_trash")
    act(owner, "delete-forever", loose)
    refused(owner.get(f"{DOCS}/{loose['id']}"), 404, "not_found")
    assert api.sql("SELECT reason, deleted_at FROM object_deletions") == [("document_purged", None)]
    files = lambda: len([path for path in api.storage_dir.rglob("*") if path.is_file()])  # noqa: E731
    before = files()
    storage = build_storage(api.app.state.settings)
    clean_once(uow(api), storage, WorkerSettings(cleanup_min_age_seconds=0))
    assert files() == before - 2
    assert api.sql("SELECT count(*) FROM object_deletions WHERE deleted_at IS NOT NULL")[0][0] == 1


def test_a_trashed_folder_is_deleted_with_its_content(api, owner):
    box = folder(owner, "Box")
    child = folder(owner, "Child", box["id"])
    upload(owner, "deep.png", parent=child["id"])
    upload(owner, "top.png", parent=box["id"])
    old, old_folder = upload(owner, "old.png", parent=child["id"]), folder(owner, "Old", child["id"])
    act(owner, "trash", old, old_folder)  # on their own, before the folder
    kept = upload(owner, "kept.png")
    act(owner, "trash", box)

    act(owner, "delete-forever", box)
    assert names(owner, include_trashed=True) == ["Old", "old.png"]  # still separate items
    assert names(owner) == ["kept.png"]
    assert api.sql("SELECT count(*) FROM object_deletions") == [(2,)]
    entry = ok(owner.get("/api/v1/audit-logs"))["items"][0]
    assert entry["details"] == "Box deleted permanently with 3 items inside"
    act(owner, "restore", old, old_folder)
    assert names(owner) == ["Old", "kept.png", "old.png"] and kept
    act(owner, "delete-forever", box, status=404)


def test_only_the_person_empties_the_trash(api, owner):
    stranger = api.signup("stranger@example.test")
    act(stranger, "trash", upload(stranger, "theirs.png"))
    box = folder(owner, "Box")
    upload(owner, "in.png", parent=box["id"])
    act(owner, "trash", box, upload(owner, "loose.png"))
    upload(owner, "kept.png")

    # However old it is, the worker leaves the trash alone.
    api.sql("UPDATE documents SET trashed_at = trashed_at - interval '1000 days' WHERE trashed_at IS NOT NULL")
    clean_once(uow(api), build_storage(api.app.state.settings), WorkerSettings(cleanup_min_age_seconds=0))
    assert api.sql("SELECT count(*) FROM documents") == [(4,)]

    member = api.member(owner, "member@example.test", "member")
    refused(member.post(f"{DOCS}/empty-trash"), 403, "forbidden")
    for _ in range(2):  # an empty trash is no error
        ok(owner.post(f"{DOCS}/empty-trash"), 204)
    assert names(owner, include_trashed=True) == []
    assert names(owner) == ["kept.png"] and names(stranger, include_trashed=True) == ["theirs.png"]
    log = ok(owner.get("/api/v1/audit-logs"))["items"]
    assert [e["details"] for e in log if e["action"] == "Delete"] == [
        "Trash emptied: files 2, folders 1"
    ]


def test_restore_reports_a_name_that_is_used_again(api, owner):
    document = upload(owner)
    act(owner, "trash", document)
    upload(owner)
    refused(act(owner, "restore", document, status=409), 409, "name_conflict")


# -- OCR ---------------------------------------------------------------------------


def test_ocr_from_upload_to_reviewed_corrections(api, owner):
    ok(owner.patch("/api/v1/me/preferences", json={"documents": {"ocrLanguage": "km"}}))
    document = upload(owner, "letter.pdf", PDF)
    job = start(owner, document, output_format="markdown")
    assert job["status"] == "queued" and job["attempt"] == 1
    assert job["options"]["language"] == "km" and job["options"]["output_format"] == "markdown"
    refused(send_job(owner, document["id"]), 409, "job_active")
    refused(act(owner, "trash", document, status=409), 409, "document_busy")
    assert names(owner) == ["letter.pdf"]

    assert run_worker(api) == 1
    job = ok(owner.get(f"{JOBS}/{job['id']}"))
    assert job["status"] == "needs_review" and job["duration_ms"] >= 0 and "error_code" not in job
    document = ok(owner.get(f"{DOCS}/{document['id']}"))
    assert document["ocr_status"] == "needs_review" and document["page_count"] == 2
    assert document["extracted_text"].startswith(LABEL)
    assert list(document["extracted_fields"]) == ["page_1", "page_2"] and "corrected_fields" not in document
    assert names(owner, search="not real ocr") == ["letter.pdf"]  # the search also reads the text

    url = f"{DOCS}/{document['id']}/extraction"
    refused(owner.put(url, json={"fields": {"page_9": "x"}}), 422, "validation")
    saved = ok(owner.put(url, json={"fields": {"page_2": "ក ខ គ"}}))
    assert saved["ocr_status"] == "needs_review" and saved["corrected_fields"]["page_2"] == "ក ខ គ"
    assert saved["extracted_fields"] == document["extracted_fields"]  # the result itself never changes
    assert saved["corrected_fields"]["page_1"] == document["extracted_fields"]["page_1"]
    assert ok(owner.put(url, json={"fields": {"page_1": "A"}, "mark_reviewed": True}))["ocr_status"] == "completed"

    # A new run gives a new result, without the old corrections.
    start(owner, document)
    assert ok(owner.get(f"{DOCS}/{document['id']}"))["corrected_fields"]["page_1"] == "A"
    run_worker(api)
    again = ok(owner.get(f"{DOCS}/{document['id']}"))
    assert again["ocr_status"] == "needs_review" and "corrected_fields" not in again
    jobs = ok(owner.get(f"{DOCS}/{document['id']}/ocr-jobs"))["items"]
    assert [job["status"] for job in jobs] == ["needs_review", "completed"]


def test_a_failed_job_is_retried_as_a_new_run(api, owner):
    document = upload(owner, "broken.png", BROKEN_PNG)
    job = start(owner, document, language="en")
    run_worker(api)
    failed = ok(owner.get(f"{JOBS}/{job['id']}"))
    assert failed["status"] == "failed" and failed["error_code"] == "engine_permanent"
    assert "could not be read" in failed["error_message"]
    retry = ok(owner.post(f"{JOBS}/{job['id']}/retry"), 202)
    assert retry["attempt"] == 2 and retry["previous_job_id"] == job["id"]
    assert retry["options"] == failed["options"]
    refused(owner.post(f"{JOBS}/{job['id']}/retry"), 409, "job_active")
    scan = upload(owner, "good.png")
    good = start(owner, scan)
    run_worker(api)
    good = ok(owner.post(f"{JOBS}/{good['id']}/retry"), 202)  # it needs review, so it may run again
    run_worker(api)
    ok(owner.put(f"{DOCS}/{scan['id']}/extraction", json={"fields": {"text": "checked"}, "mark_reviewed": True}))
    refused(owner.post(f"{JOBS}/{good['id']}/retry"), 409, "invalid_transition")
    refused(owner.put(f"{DOCS}/{document['id']}/extraction", json={"fields": {"a": 1}}), 409, "no_result")


def test_the_same_request_key_starts_one_job(api, owner):
    document = upload(owner)
    send = lambda: owner.post(f"{DOCS}/{document['id']}/ocr-jobs", headers={"Idempotency-Key": "key-12345"})  # noqa: E731
    assert ok(send(), 202)["id"] == ok(send(), 202)["id"]


def test_ocr_needs_an_active_document(api, owner):
    document = upload(owner)
    act(owner, "trash", document)
    refused(send_job(owner, document["id"]), 409, "document_trashed")
    refused(send_job(owner, uuid.uuid4()), 404, "not_found")


def test_history_settings_remove_old_runs(api, owner):
    kept, cleaned = api.signup("kept@example.test"), owner
    for client in (kept, cleaned):
        document = upload(client)
        for _ in range(2):
            start(client, document)
            run_worker(api)
    clean = lambda: clean_once(uow(api), build_storage(api.app.state.settings), WorkerSettings())  # noqa: E731
    ok(cleaned.patch("/api/v1/me/preferences", json={"documents": {"saveHistory": False}}))
    clean()
    assert ok(kept.get(JOBS))["total"] == 2 and ok(cleaned.get(JOBS))["total"] == 1
    assert ok(cleaned.get(f"{DOCS}/{document['id']}"))["extracted_text"]

    # "Keep OCR history: 30 days" removes older runs, also the last one.
    ok(cleaned.patch("/api/v1/me/preferences", json={"privacy": {"ocrHistoryDays": 30}}))
    clean()
    assert ok(cleaned.get(JOBS))["total"] == 1
    api.sql("UPDATE ocr_jobs SET finished_at = now() - interval '31 days'")
    clean()
    assert ok(kept.get(JOBS))["total"] == 2 and ok(cleaned.get(JOBS))["total"] == 0
    assert ok(cleaned.get(f"{DOCS}/{document['id']}"))["ocr_status"] == "not_processed"


# -- who may do what -----------------------------------------------------------------


def test_another_workspace_sees_nothing(api, owner):
    stranger = api.signup("stranger@example.test")
    box, document = folder(owner, "Private"), upload(owner)
    job = start(owner, document)
    assert names(stranger) == [] and ok(stranger.get(f"{DOCS}/search"))["total"] == 0 and ok(stranger.get(JOBS))["total"] == 0
    for method, url, body in [
        ("GET", f"{DOCS}/{document['id']}", None),
        ("GET", f"{DOCS}/{document['id']}/content", None),
        ("GET", f"{FOLDERS}/{box['id']}/path", None),
        ("PATCH", f"{DOCS}/{document['id']}", {"name": "x"}),
        ("POST", f"{DOCS}/{document['id']}/copy", {}),
        ("PUT", f"{DOCS}/{document['id']}/extraction", {"fields": {"a": 1}}),
        ("POST", f"{DOCS}/move", {"ids": [document["id"]]}),
        ("POST", f"{DOCS}/trash", {"ids": [document["id"]]}),
        ("POST", f"{DOCS}/restore", {"ids": [document["id"]]}),
        ("POST", f"{DOCS}/delete-forever", {"ids": [document["id"]]}),
        ("POST", FOLDERS, {"name": "x", "parent_id": box["id"]}),
        ("GET", f"{JOBS}/{job['id']}", None),
        ("POST", f"{JOBS}/{job['id']}/retry", None),
        ("POST", f"{DOCS}/{document['id']}/ocr-jobs", {}),
        ("GET", f"{DOCS}/{document['id']}/ocr-jobs", None),
    ]:
        refused(stranger.request(method, url, json=body), 404, "not_found")
    refused(send_file(stranger, "x.png", parent=box["id"]), 404, "not_found")


def test_roles_limit_documents(api, owner):
    member = api.member(owner, "member@example.test", "member")
    viewer = api.member(owner, "viewer@example.test", "viewer")
    document = upload(member, "from-member.png")
    assert document["owner_id"] == me(member)["id"]
    assert names(viewer) == names(owner) == ["from-member.png"]
    assert viewer.get(document["preview_url"]).content == PNG
    ok(member.patch(f"{DOCS}/{document['id']}", json={"name": "m.png"}))
    for client in (member, viewer):
        for action in ("trash", "restore", "delete-forever"):
            refused(act(client, action, document, status=403), 403, "forbidden")
    refused(send_file(viewer, "x.png"), 403, "forbidden")
    refused(viewer.patch(f"{DOCS}/{document['id']}", json={"name": "x"}), 403, "forbidden")
    refused(send_job(viewer, document["id"]), 403, "forbidden")
    refused(api.browser().get(DOCS), 401, "unauthorized")
    refused(send_file(api.browser(), "x.png"), 401, "unauthorized")


def test_changes_are_in_the_audit_log(api, owner):
    document = upload(owner)
    act(owner, "trash", document)
    act(owner, "delete-forever", document)
    log = ok(owner.get("/api/v1/audit-logs"))["items"]
    actions = [entry["action"] for entry in log if entry["target_id"] == document["id"]]
    assert actions == ["Delete", "Archive", "Create"]
