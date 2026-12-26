"""Shared by the HTTP tests that upload files and run OCR."""

from __future__ import annotations

import struct

from app.db.session import create_session_factory
from app.db.uow import unit_of_work_factory
from app.services import build_storage
from tests.api_client import Api, ok
from worker.development import DevelopmentEngine, stored_pages
from worker.loop import Worker
from worker.main import attempt_policy
from worker.settings import WorkerSettings

DOCS = "/api/v1/documents"
JOBS = "/api/v1/ocr/jobs"
PNG = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 640, 480) + b"\x08\x02\x00\x00\x00"
PDF = b"%PDF-1.4\n1 0 obj <</Type /Pages /Count 2>>\n2 0 obj <</Type /Page>>\n3 0 obj <</Type/Page>>\n%%EOF"
BROKEN_PNG = b"\x89PNG\r\n\x1a\nbroken"


def upload(client, name="scan.png", data=PNG, parent=None):
    return ok(send_file(client, name, data, parent), 201)


def send_file(client, name="scan.png", data=PNG, parent=None):
    return client.post(DOCS, files={"file": (name, data)}, data={"parent_id": parent} if parent else {})


def start(client, document, **options):
    return ok(send_job(client, document["id"], **options), 202)


def send_job(client, document_id, **options):
    return client.post(f"{DOCS}/{document_id}/ocr-jobs", json=options)


def uow(api: Api):
    return unit_of_work_factory(create_session_factory(api.engine))


def run_worker(api: Api) -> int:
    """Process every waiting job with the placeholder engine. Returns how many."""
    settings = api.app.state.settings
    worker = Worker(
        worker_id="test-worker", uow_factory=uow(api), engine=DevelopmentEngine(),
        pages_for=stored_pages(build_storage(settings)), policy=attempt_policy(settings), settings=WorkerSettings(),
    )
    done = 0
    while worker.run_once():
        done += 1
    return done
