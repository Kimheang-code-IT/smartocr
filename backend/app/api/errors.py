"""One error format for the whole API (DEC-33).

``{"error": {"code", "message", "request_id", "fields"?}}``, as the frontend's
``ApiErrorBody`` expects. ``code`` is the error's ``reason`` when it has one,
otherwise a general code for its class. An unexpected error is logged with its
class name and answered with a neutral message: exception text can contain SQL
values or file names.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.shared.errors import (
    AuthenticationRequired,
    Conflict,
    DomainError,
    PayloadTooLarge,
    PermissionDenied,
    ResourceNotFound,
    StorageUnavailable,
    TooManyAttempts,
    UnsupportedMediaType,
    ValidationFailed,
)

logger = logging.getLogger(__name__)

_WIRE: dict[type[DomainError], tuple[int, str]] = {
    AuthenticationRequired: (401, "unauthorized"),
    PermissionDenied: (403, "forbidden"),
    ResourceNotFound: (404, "not_found"),
    Conflict: (409, "conflict"),
    PayloadTooLarge: (413, "too_large"),
    UnsupportedMediaType: (415, "unsupported_type"),
    ValidationFailed: (422, "validation"),
    TooManyAttempts: (429, "too_many_attempts"),
    StorageUnavailable: (503, "storage_unavailable"),
}


def error_response(
    request: Request, status: int, code: str, message: str, fields: dict[str, list[str]] | None = None
) -> JSONResponse:
    error: dict[str, Any] = {"code": code, "message": message, "request_id": request.state.request_id}
    if fields:
        error["fields"] = fields
    return JSONResponse({"error": error}, status_code=status)


def _sentence(message: str) -> str:
    text = message[:1].upper() + message[1:]
    return text if text.endswith((".", "!", "?")) else f"{text}."


def _domain(request: Request, error: DomainError) -> JSONResponse:
    status, code = _WIRE[type(error)]
    reason, field = error.details.get("reason"), error.details.get("field")
    if reason:
        code = str(reason)
    elif isinstance(error, Conflict):
        code = {"name": "name_conflict", "version": "stale_version"}.get(field, code)
    message = _sentence(error.message)
    fields = {str(field): [message]} if field and status == 422 else None
    return error_response(request, status, code, message, fields)


def _request_validation(request: Request, error: RequestValidationError) -> JSONResponse:
    fields: dict[str, list[str]] = {}
    for item in error.errors():
        # ("body", "email") -> "email". The rejected value itself is never repeated:
        # it could be a password.
        name = ".".join(str(part) for part in item["loc"][1:]) or "body"
        fields.setdefault(name, []).append(item["msg"])
    return error_response(request, 422, "validation", "Some fields are not valid.", fields)


def _http(request: Request, error: HTTPException) -> JSONResponse:
    codes = {404: "not_found", 405: "method_not_allowed"}
    return error_response(
        request, error.status_code, codes.get(error.status_code, "http_error"), _sentence(str(error.detail))
    )


def unexpected_error(request: Request, error: Exception) -> JSONResponse:
    logger.error(
        "api_unexpected_error request_id=%s error=%s", request.state.request_id, type(error).__name__,
        exc_info=error if logger.isEnabledFor(logging.DEBUG) else None,
    )
    return error_response(request, 500, "internal_error", "Something went wrong on our side. Try again.")


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(DomainError, _domain)
    app.add_exception_handler(RequestValidationError, _request_validation)
    app.add_exception_handler(HTTPException, _http)
