"""/me: settings of the signed-in person. No route takes a user id."""

from __future__ import annotations

import base64
import uuid
from typing import Any

from fastapi import APIRouter, Body, Response

from app.api.auth import Short
from app.api.deps import SESSION_COOKIE, ApiModel, Reauth, ServicesDep, Who
from app.modules.users.account_service import ProfileView

router = APIRouter(prefix="/me", tags=["account"])


class ProfileBody(ApiModel):
    name: Short
    display_name: Short | None = None
    phone: Short | None = None
    job_title: Short | None = None
    organization: Short | None = None


class AvatarBody(ApiModel):
    image: str


class EmailBody(ApiModel):
    email: Short


class CodeBody(ApiModel):
    code: Short


class ChangePasswordBody(ApiModel):
    current_password: Short
    new_password: Short


class DeleteAccountBody(ApiModel):
    confirm_email: Short


def profile_body(view: ProfileView) -> dict:
    user, profile = view.user, view.profile
    avatar = None
    if profile and profile.avatar_bytes:
        avatar = f"data:{profile.avatar_mime};base64,{base64.b64encode(profile.avatar_bytes).decode()}"
    return {
        "id": user.id,
        "name": user.display_name,
        "display_name": profile.preferred_name if profile else None,
        "email": user.email,
        "email_verified": user.email_verified,
        "pending_email": view.pending_email,
        "phone": profile.phone if profile else None,
        "job_title": user.position,
        "organization": profile.organization if profile else None,
        "avatar_url": avatar,
        "created_at": user.created_at,
    }


@router.get("/preferences")
def get_preferences(who: Who, services: ServicesDep) -> dict[str, Any]:
    return services.account.preferences(who)


@router.patch("/preferences")
def update_preferences(who: Who, services: ServicesDep, patch: dict[str, Any] = Body()) -> dict[str, Any]:
    return services.account.update_preferences(who, patch)


@router.get("/profile")
def get_profile(who: Who, services: ServicesDep) -> dict:
    return profile_body(services.account.profile(who))


@router.patch("/profile")
def update_profile(body: ProfileBody, who: Who, services: ServicesDep) -> dict:
    return profile_body(
        services.account.update_profile(
            who, name=body.name, preferred_name=body.display_name, phone=body.phone,
            position=body.job_title, organization=body.organization,
        )
    )


@router.put("/avatar")
def set_avatar(body: AvatarBody, who: Who, services: ServicesDep) -> dict:
    return profile_body(services.account.set_avatar(who, body.image))


@router.delete("/avatar")
def remove_avatar(who: Who, services: ServicesDep) -> dict:
    return profile_body(services.account.remove_avatar(who))


@router.post("/email")
def request_email_change(body: EmailBody, who: Who, services: ServicesDep, reauth: Reauth = None) -> dict:
    pending, code = services.account.request_email_change(who, body.email, reauth)
    # DEVELOPMENT ONLY: without a mail service the code can only be shown here.
    # The whole login is refused outside development (see create_app).
    return {"pending_email": pending, "demo_code": code}


@router.post("/email/confirm")
def confirm_email_change(body: CodeBody, who: Who, services: ServicesDep) -> dict:
    return profile_body(services.account.confirm_email_change(who, body.code))


@router.delete("/email")
def cancel_email_change(who: Who, services: ServicesDep) -> dict:
    return profile_body(services.account.cancel_email_change(who))


@router.get("/security")
def get_security(who: Who, services: ServicesDep) -> dict:
    view = services.account.security(who)
    return {
        "email_verified": view.email_verified,
        "pending_email": view.pending_email,
        "password_change_available": view.has_password,
        "two_factor": {"available": False, "enabled": False},
        "providers": [
            {"id": "password", "name": "Email and password", "connected": view.has_password, "available": True},
            {"id": "google", "name": "Google", "connected": False, "available": False},
            {"id": "microsoft", "name": "Microsoft", "connected": False, "available": False},
        ],
        "sessions": [
            {
                "id": item.id,
                "device": item.device,
                "ip_location": None,
                "created_at": item.created_at,
                "last_active_at": item.last_active_at,
                "current": item.id == who.session_id,
            }
            for item in view.sessions
        ],
        "login_history": [
            {
                "id": item.id,
                "at": item.at,
                "device": item.device,
                "ip_location": None,
                "success": item.success,
                "reason": item.reason,
            }
            for item in view.logins
        ],
    }


@router.post("/password", status_code=204)
def change_password(body: ChangePasswordBody, who: Who, services: ServicesDep, reauth: Reauth = None) -> None:
    services.account.change_password(who, body.current_password, body.new_password, reauth)


@router.delete("/sessions/{session_id}", status_code=204)
def revoke_session(session_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    services.account.revoke_session(who, session_id)


@router.delete("/sessions")
def revoke_other_sessions(who: Who, services: ServicesDep, reauth: Reauth = None) -> dict:
    return {"revoked": services.account.revoke_other_sessions(who, reauth)}


@router.get("/export")
def export_data(who: Who, services: ServicesDep) -> dict:
    return services.privacy.export(who)


@router.delete("/ocr-history")
def clear_ocr_history(who: Who, services: ServicesDep, reauth: Reauth = None) -> dict:
    return {"removed": services.privacy.clear_history(who, reauth)}


@router.delete("/documents")
def delete_own_documents(who: Who, services: ServicesDep, reauth: Reauth = None) -> dict:
    return {"removed": services.privacy.delete_documents(who, reauth)}


@router.delete("", status_code=204)
def delete_account(
    body: DeleteAccountBody, who: Who, response: Response, services: ServicesDep, reauth: Reauth = None
) -> None:
    services.account.delete_account(who, body.confirm_email, reauth)
    response.delete_cookie(SESSION_COOKIE, path="/api")
