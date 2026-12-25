"""The SmartOCR API: ``uvicorn --factory app.main:create_app`` (DEC-33).

``create_app`` connects settings, database, services and routes. Nothing is
created when this module is imported, so tests can build an app of their own.

Status: AI-drafted under ``DEC-33``; the owner's review and Kimheang's review of
the routes and security rules are pending.
"""

from __future__ import annotations

import logging
import re
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from app.api import assistant, auth, billing, developer, documents, me, ocr, platform, reports, workspace
from app.api.errors import error_response, install_error_handlers, unexpected_error
from app.core.config import Settings, get_settings
from app.db.session import create_db_engine, create_session_factory
from app.db.uow import unit_of_work_factory
from app.services import build_services

_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
_REQUEST_ID = re.compile(r"[A-Za-z0-9-]{8,64}")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=settings.log_level.upper())
    if not settings.development_login:
        raise RuntimeError(
            "No sign-in is configured. The OIDC login does not exist yet (D4); on a "
            "developer's computer set APP_ENV=development and DEVELOPMENT_LOGIN=true."
        )
    engine = create_db_engine(settings.database_url, echo=settings.db_echo)

    app = FastAPI(title="SmartOCR API", version="0.1.0")
    app.state.settings = settings
    app.state.services = build_services(settings, unit_of_work_factory(create_session_factory(engine)))
    app.router.add_event_handler("shutdown", engine.dispose)

    install_error_handlers(app)
    for router in (
        auth.router, me.router, workspace.router, platform.router, documents.folders, documents.router,
        ocr.document_jobs, ocr.router, developer.router, reports.router, reports.activity, assistant.router,
        billing.router,
    ):
        app.include_router(router, prefix="/api/v1")

    @app.middleware("http")
    async def request_guard(request: Request, call_next):
        started = time.monotonic()
        given = request.headers.get("x-request-id", "")
        request.state.request_id = given if _REQUEST_ID.fullmatch(given) else str(uuid.uuid4())
        origin = request.headers.get("origin")
        if request.method not in _SAFE_METHODS and origin and origin not in settings.origins:
            # Another website must not be able to act with this person's cookie (CSRF).
            response = error_response(request, 403, "origin_not_allowed", "This website may not call the API.")
        else:
            try:
                response = await call_next(request)
            except Exception as error:  # noqa: BLE001 - the last place that can answer in our format
                response = unexpected_error(request, error)
            call = getattr(request.state, "api_call", None)
            if call is not None:
                await run_in_threadpool(
                    app.state.services.keys.finish_call, call.event_id,
                    status=response.status_code, latency_ms=round((time.monotonic() - started) * 1000),
                )
        response.headers["x-request-id"] = request.state.request_id
        response.headers.setdefault("cache-control", "no-store")
        response.headers["x-content-type-options"] = "nosniff"
        return response

    # Added last, so it runs first and error answers also carry the CORS headers.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["content-type", "x-reauth-token", "x-request-id", "idempotency-key"],
        expose_headers=["x-request-id"],
    )
    return app
