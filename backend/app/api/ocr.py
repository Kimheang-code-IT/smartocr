"""OCR jobs: ``/api/v1/ocr`` and ``/api/v1/documents/{id}/ocr-jobs`` (DEC-33, DEC-35)."""

from __future__ import annotations

import io
import json
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import Field, ValidationError

from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body, present, signed_in_or_key
from app.api.multipart import read_upload
from app.modules.auth.context import SignedIn
from app.modules.ocr.job_service import JobView
from app.modules.ocr.options import PRIMARY_MODEL
from app.modules.ocr.repository import OcrJobRecord
from app.shared.errors import ValidationFailed

router = APIRouter(prefix="/ocr", tags=["ocr"])
document_jobs = APIRouter(prefix="/documents/{document_id}/ocr-jobs", tags=["ocr"])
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
    model_id: Annotated[str, Field(max_length=100)] | None = None
    output_format: Literal["text", "markdown", "json"] | None = None
    preprocess: bool | None = None
    auto_rotate: bool | None = None
    preserve_layout: bool | None = None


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


def _duration(job: OcrJobRecord) -> int | None:
    if job.started_at is None or job.finished_at is None:
        return None
    return round((job.finished_at - job.started_at).total_seconds() * 1000)


def job_body(view: JobView) -> dict:
    job = view.job
    body = {
        "id": job.id,
        "document_id": job.document_id,
        "document_name": view.document_name,
        "status": view.status,
        "attempt": job.run_number,  # 2 after the first retry
        "previous_job_id": job.previous_job_id,
        "worker_attempts": job.attempt_count,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "started_at": job.started_at,
        "finished_at": job.finished_at,
        "duration_ms": _duration(job),
        # While a job waits for its next automatic attempt, the last error is not final.
        "error_code": job.last_error_code if job.status == "failed" else None,
        "error_message": error_message(job.last_error_code) if job.status == "failed" else None,
        "options": (
            {name: job.options.get(stored) for name, stored in _OPTION_NAMES.items()} if job.options else None
        ),
        "links": _links(job.id),
    }
    return present(body)


def _links(job_id: uuid.UUID) -> dict:
    return {"self": f"/api/v1/ocr/jobs/{job_id}", "result": f"/api/v1/ocr/jobs/{job_id}/result"}


def _chosen(options: OptionsBody) -> dict:
    if options.model_id not in (None, "", PRIMARY_MODEL):
        raise ValidationFailed(
            f"This OCR model is not connected. Choose {PRIMARY_MODEL}.", details={"field": "model_id"}
        )
    return {_OPTION_NAMES[name]: value for name, value in options.model_dump().items()}


@router.get("/jobs")
def list_jobs(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.jobs.list(who, page), job_body)


@document_jobs.get("")
def list_document_jobs(document_id: uuid.UUID, who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.jobs.list(who, page, document_id=document_id), job_body)


@document_jobs.post("", status_code=202)
def start_job(
    document_id: uuid.UUID,
    who: Who,
    services: ServicesDep,
    options: OptionsBody | None = None,
    idempotency_key: Annotated[str | None, Header(min_length=8, max_length=100)] = None,
) -> dict:
    """202: the job is queued; ask ``GET /ocr/jobs/{id}`` for its progress."""
    chosen = _chosen(options or OptionsBody())
    return job_body(services.jobs.start(who, document_id, chosen, request_key=idempotency_key))


@router.get("/jobs/{job_id}")
def get_job(job_id: uuid.UUID, who: JobReader, services: ServicesDep) -> dict:
    return job_body(services.jobs.get(who, job_id))


@router.get("/jobs/{job_id}/result")
def get_result(job_id: uuid.UUID, who: JobReader, services: ServicesDep) -> dict:
    """409 until the job has finished. An empty text means: this view does not exist."""
    result = services.jobs.result(who, job_id)
    job, pages = result.view.job, result.pages
    text = "\n\n".join(page.text for page in pages)
    fields = {f"page_{page.number}": page.text for page in pages}
    return {
        "job_id": job_id,
        "status": result.view.status,
        "text": text,
        "markdown": text if (job.options or {}).get("outputFormat") == "markdown" else "",
        "json": json.dumps(fields, ensure_ascii=False, indent=2),
        "tables": "",  # the engine has no separate table output yet (D5)
        "raw": "\n\n".join(page.raw for page in pages),
        "page_count": len(pages),
        "duration_ms": _duration(job) or 0,
        "extracted_fields": fields,
        "pages": [{"page": page.number, "text": page.text} for page in pages],
    }


@router.post("/extract", status_code=202)
async def extract(
    request: Request,
    who: Annotated[SignedIn, Depends(signed_in_or_key("ocr:extract"))],
    services: ServicesDep,
    idempotency_key: Annotated[str | None, Header(min_length=8, max_length=100)] = None,
) -> dict:
    """For programs: upload one file and start OCR in one call. Multipart: ``file`` and any
    job option, such as ``language``.

    Sending the same ``Idempotency-Key`` again returns the first job.
    """
    upload = await read_upload(request)
    try:
        chosen = _chosen(OptionsBody.model_validate(upload.fields))
    except ValidationError as error:
        field = str(error.errors()[0]["loc"][0])
        raise ValidationFailed(f"The option {field} is not valid.", details={"field": field}) from None

    def run() -> JobView:
        # Separate from the keys that people's browsers send for the same workspace.
        key = f"extract:{idempotency_key}" if idempotency_key else None
        earlier = services.jobs.find_by_request_key(who, key) if key else None
        if earlier is not None:
            return earlier
        document = services.items.upload_with_key(who, io.BytesIO(upload.data), name=upload.name or "document")
        return services.jobs.start(who, document.id, chosen, request_key=key)

    view = await run_in_threadpool(run)
    return {
        "job_id": view.job.id,
        "status": view.job.status,
        "submitted_at": view.job.created_at,
        "document": {"id": view.job.document_id, "filename": view.document_name},
        "links": _links(view.job.id),
    }


@router.post("/jobs/{job_id}/retry", status_code=202)
def retry_job(job_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    """Run a failed job, or one that needs review, again with the same options."""
    return job_body(services.jobs.retry(who, job_id))
