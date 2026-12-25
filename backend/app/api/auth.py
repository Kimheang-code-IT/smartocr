"""/auth: session, login, sign-up, logout and password re-check."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Request, Response
from pydantic import StringConstraints

from app.api.deps import SESSION_COOKIE, ApiModel, RequestInfoDep, ServicesDep, Who
from app.modules.auth.context import SignedIn

router = APIRouter(prefix="/auth", tags=["auth"])

#: Longer values are refused before any hashing is done.
Short = Annotated[str, StringConstraints(max_length=320)]


class LoginBody(ApiModel):
    email: Short
    password: Short


class SignupBody(LoginBody):
    name: Short


class PasswordBody(ApiModel):
    password: Short


def session_body(who: SignedIn) -> dict:
    workspace = None
    if who.account_id is not None:
        workspace = {"id": who.account_id, "name": who.account_name, "role": who.role}
    return {
        "user": {
            "id": who.user_id,
            "name": who.name,
            "email": who.email,
            "position": who.position,
            "platform_role": who.platform_role,
            "active_workspace": workspace,
        },
        "signed_in_at": who.signed_in_at,
    }


def _set_cookie(request: Request, response: Response, token: str) -> None:
    # A browser session cookie: the server decides when the session really ends.
    response.set_cookie(
        SESSION_COOKIE, token, httponly=True, samesite="lax", path="/api",
        secure=request.app.state.settings.app_env != "development",
    )


@router.get("/session")
def get_session(who: Who) -> dict:
    return session_body(who)


@router.post("/login")
def login(body: LoginBody, request: Request, response: Response, services: ServicesDep, info: RequestInfoDep) -> dict:
    token, who = services.auth.login(body.email, body.password, info)
    _set_cookie(request, response, token)
    return session_body(who)


@router.post("/signup", status_code=201)
def signup(body: SignupBody, request: Request, response: Response, services: ServicesDep, info: RequestInfoDep) -> dict:
    token, who = services.auth.signup(body.name, body.email, body.password, info)
    _set_cookie(request, response, token)
    return session_body(who)


@router.post("/logout", status_code=204)
def logout(who: Who, response: Response, services: ServicesDep) -> None:
    services.auth.logout(who)
    response.delete_cookie(SESSION_COOKIE, path="/api")


@router.post("/reauthenticate")
def reauthenticate(body: PasswordBody, who: Who, services: ServicesDep) -> dict:
    token, expires_at = services.auth.reauthenticate(who, body.password)
    return {"token": token, "expires_at": expires_at}
