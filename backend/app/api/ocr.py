"""OCR jobs: ``/api/v1/ocr`` (DEC-33)."""

from __future__ import annotations

import io
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.concurrency import run_in_threadpool

from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body, read_file, signed_in_or_key
from app.modules.auth.context import SignedIn
from app.modules.ocr.job_service import JobView

router = APIRouter(prefix="/ocr", tags=["ocr"])
JobReader = Annotated[SignedIn, Depends(signed_in_or_key("jobs:read"))]

#: Safe explanations for the fixed error codes of ``ocr/processing.py`` and the queue.
_MESSAGES = {
    "engine_transient": "The OCR model could not answer. Try again later.",
    "engine_permanent": "The file could not be read. It may be damaged or protected.",
    "engine_unexpected": "The OCR model failed. Try again later.",
    "invalid_output": "The OCR result was not usable, or the document has too many pages.",
    "no_pages": "No pages were found in this file.",
    "source_missing": "The original file is missing from storage.",
    "storage_unavailable": "The file storage could not be reached. Try again later.",
    "attempt_deadline": "OCR took too long and was stopped.",
    "lease_expired": "The OCR worker stopped before it finished. Try again.",
}


class OptionsBody(ApiModel):
    """Missing options come from the user's document settings."""

    language: Literal["auto", "km", "en"] | None = None
    auto_detect_language: bool | None = None
    model_id: Literal["", "dots-mocr"] | None = None
    output_format: Literal["text", "markdown", "json"] | None = None
    preprocess: bool | None = None
    auto_rotate: bool | None = None
    preserve_layout: bool | None = None


class StartBody(ApiModel):
    document_id: uuid.UUID
    options: OptionsBody = OptionsBody()


#: API name -> name inside the stored options (the frontend's camelCase)
_OPTION_NAMES = {
    "language": "language",
    "auto_detect_language": "autoDetectLanguage",
    "model_id": "modelId",
    "output_format": "outputFormat",
    "preprocess": "preprocess",
    "auto_rotate": "autoRotate",
    "preserve_layout": "preserveLayout",
}


def error_message(code: str | None) -> str:
    return _MESSAGES.get(code or "", "OCR failed. Try again.")


def job_body(view: JobView) -> dict:
    job = view.job
    duration = (
        round((job.finished_at - job.started_at).total_seconds() * 1000)
        if job.started_at and job.finished_at
        else None
    )
    return {
        "id": job.id,
        "document_id": job.document_id,
        "document_name": view.document_name,
        "status": view.status,
        "run_number": job.run_number,
        "previous_job_id": job.previous_job_id,
        "worker_attempts": job.attempt_count,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "started_at": job.started_at,
        "finished_at": job.finished_at,
        "duration_ms": duration,
        # While a job waits for its next automatic attempt, the last error is not final.
        "error_code": job.last_error_code if job.status == "failed" else None,
        "error_message": error_message(job.last_error_code) if job.status == "failed" else None,
        "options": (
            {name: job.options.get(stored) for name, stored in _OPTION_NAMES.items()} if job.options else None
        ),
    }


@router.get("/jobs")
def list_jobs(who: Who, page: Paging, services: ServicesDep, document_id: uuid.UUID | None = None) -> dict:
    return page_body(services.jobs.list(who, page, document_id=document_id), job_body)


@router.post("/jobs", status_code=202)
def start_job(
    body: StartBody,
    who: Who,
    services: ServicesDep,
    idempotency_key: Annotated[str | None, Header(min_length=8, max_length=100)] = None,
) -> dict:
    """202: the job is queued; ask ``GET /ocr/jobs/{id}`` for its progress."""
    chosen = {_OPTION_NAMES[name]: value for name, value in body.options.model_dump().items()}
    return job_body(services.jobs.start(who, body.document_id, chosen, request_key=idempotency_key))


@router.get("/jobs/{job_id}")
def get_job(job_id: uuid.UUID, who: JobReader, services: ServicesDep) -> dict:
    return job_body(services.jobs.get(who, job_id))


@router.get("/jobs/{job_id}/result")
def get_result(job_id: uuid.UUID, who: JobReader, services: ServicesDep) -> dict:
    pages = services.jobs.pages(who, job_id)
    return {"job_id": job_id, "status": "completed", "pages": [{"page": n, "text": text} for n, text in pages]}


@router.post("/extract", status_code=202)
async def extract(
    request: Request,
    who: Annotated[SignedIn, Depends(signed_in_or_key("ocr:extract"))],
    services: ServicesDep,
    idempotency_key: Annotated[str, Header(min_length=8, max_length=100)],
    name: Annotated[str, Query(max_length=1000)] = "document",
) -> dict:
    """For programs: upload one file (the request body) and start OCR in one call.

    Sending the same ``Idempotency-Key`` again returns the first job.
    """
    data = await read_file(request)

    def run() -> JobView:
        # Separate from the keys that people's browsers send for the same workspace.
        key = f"extract:{idempotency_key}"
        earlier = services.jobs.find_by_request_key(who, key)
        if earlier is not None:
            return earlier
        document = services.items.upload_with_key(who, io.BytesIO(data), name=name)
        return services.jobs.start(who, document.id, {}, request_key=key)

    view = await run_in_threadpool(run)
    return {
        "job_id": view.job.id,
        "document_id": view.job.document_id,
        "status": view.job.status,
        "submitted_at": view.job.created_at,
    }


@router.post("/jobs/{job_id}/retry", status_code=202)
def retry_job(job_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    """Start a new run of a failed job with the same options."""
    return job_body(services.jobs.retry(who, job_id))
