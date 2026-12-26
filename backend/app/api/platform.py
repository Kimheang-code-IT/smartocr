"""/admin: the platform administration portal. Every route needs a platform role."""

from __future__ import annotations

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Query

from app.api.auth import Short
from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.api.ocr import error_message
from app.api.workspace import audit_body
from app.modules.billing.service import FREE_PLAN
from app.modules.users.platform_service import PlatformUserView

router = APIRouter(prefix="/admin", tags=["platform administration"])


class UserBody(ApiModel):
    name: Short
    position: Short | None = None


class UserStatusBody(ApiModel):
    status: Literal["active", "suspended"]
    reason: Short | None = None


class PlatformRoleBody(ApiModel):
    platform_role: Literal["super_admin", "admin"] | None


def user_body(view: PlatformUserView) -> dict:
    user = view.user
    return {
        "id": user.id,
        "name": user.display_name,
        "email": user.email,
        "position": user.position,
        "platform_role": user.platform_role,
        "status": view.status,
        "created_at": user.created_at,
        "last_login_at": user.last_login_at,
        "memberships": [
            {
                "workspace_id": item.account_id,
                "workspace_name": item.account_name,
                "role": item.role,
                "disabled": item.status == "disabled",
            }
            for item in view.memberships
        ],
    }


@router.get("/users")
def list_users(who: Who, page: Paging, services: ServicesDep, q: str | None = None) -> dict:
    return page_body(services.platform_users.list_users(who, page, q=q), user_body)


@router.get("/users/{user_id}")
def get_user(user_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.get_user(who, user_id))


@router.patch("/users/{user_id}")
def update_user(user_id: uuid.UUID, body: UserBody, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.update_user(who, user_id, name=body.name, position=body.position))


@router.put("/users/{user_id}/status")
def set_user_status(user_id: uuid.UUID, body: UserStatusBody, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.set_suspended(who, user_id, body.status == "suspended"))


@router.put("/users/{user_id}/platform-role")
def set_platform_role(user_id: uuid.UUID, body: PlatformRoleBody, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.set_platform_role(who, user_id, body.platform_role))


@router.get("/audit-logs")
def list_audit_logs(
    who: Who, page: Paging, services: ServicesDep,
    scope: Literal["platform", "workspace"] | None = None,
    workspace_id: uuid.UUID | None = None, action: str | None = None,
) -> dict:
    return page_body(
        services.platform_users.audit_log(who, page, scope=scope, account_id=workspace_id, action=action),
        audit_body,
    )


def _days(rows: list[dict]) -> list[dict]:
    return [{name: row[name] for name in ("date", "completed", "failed", "pages")} for row in rows]


@router.get("/overview")
def overview(who: Who, services: ServicesDep) -> dict:
    data = services.platform_stats.overview(who)
    totals, jobs = data["totals"], data["jobs"]
    return {
        "users": {
            "total": totals["users"],
            "active": totals["active_users"],
            "suspended": totals["users"] - totals["active_users"],
            "admins": totals["admins"],
        },
        "workspaces": totals["workspaces"],
        "documents": totals["documents"],
        "storage_bytes": totals["storage_bytes"],
        "ocr": {
            "total": jobs["total"],
            "completed": jobs["completed"],
            "failed": jobs["failed"],
            "in_flight": jobs["queued"] + jobs["processing"],
            "pages": jobs["pages"],
        },
        "api_requests": totals["api_requests"],
        "jobs_by_day": _days(data["days"]),
    }


@router.get("/workspaces")
def list_workspaces(who: Who, page: Paging, services: ServicesDep) -> dict:
    # There are no paid plans and no workspace suspension yet, so every workspace is active.
    return page_body(
        services.platform_stats.workspaces(who, page), lambda row: {**row, "plan": FREE_PLAN["name"], "status": "active"}
    )


@router.get("/usage")
def usage(who: Who, services: ServicesDep, days: Annotated[int, Query(ge=1, le=90)] = 30) -> dict:
    data = services.platform_stats.usage(who, days)
    by_day = _days(data["days"])
    return {
        "by_day": by_day,
        "by_user": data["users"],
        "totals": {
            "ocr_jobs": sum(day["completed"] + day["failed"] for day in by_day),
            "pages": sum(day["pages"] for day in by_day),
            "api_requests": data["totals"]["api_requests"],
            "storage_bytes": data["totals"]["storage_bytes"],
        },
    }


@router.get("/system/health")
def system_health(who: Who, services: ServicesDep) -> dict:
    data = services.platform_stats.health(who)
    jobs = data["jobs"]
    return {
        "jobs": {name: jobs[name] for name in ("queued", "processing", "failed", "completed")},
        "recent_failures": [
            {
                "job_id": row["job_id"],
                # Not the file name: administrators do not see document contents.
                "document_name": f"Document {str(row['document_id'])[:8]}",
                "at": row["at"],
                "error": error_message(row["error_code"]),
            }
            for row in data["failures"]
        ],
        "api_requests": data["totals"]["api_requests"],
        "api_errors": data["totals"]["api_errors"],
        "services": [
            {"key": "api", "status": "operational", "detail": "Answered this request."},
            {"key": "database", "status": "operational", "detail": "Answered this request."},
            {"key": "queue", "status": "operational", "detail": f"{jobs['queued']} waiting, {jobs['processing']} running."},
            # The API cannot see the worker or its model, so it does not claim that they work.
            {"key": "ocr_model", "status": "unknown", "detail": "Runs in the OCR worker, which reports no health yet."},
            {"key": "storage", "status": "unknown", "detail": "Not checked."},
        ],
    }
