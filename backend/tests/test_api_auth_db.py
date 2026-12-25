"""Login, sessions and personal settings over HTTP (DEC-33). AI-written, synthetic data."""

from __future__ import annotations

import base64

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app
from tests.api_client import ORIGIN, PASSWORD, me, ok, reauth, refused

pytestmark = pytest.mark.db

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"synthetic").decode()
LOGIN = "/api/v1/auth/login"


def test_signup_login_logout(api):
    ann = api.signup("Ann@Example.test", "Ann")
    user = me(ann)
    assert (user["email"], user["platform_role"]) == ("ann@example.test", None)
    assert user["active_workspace"]["role"] == "owner"

    ok(ann.post("/api/v1/auth/logout"), 204)
    refused(ann.get("/api/v1/auth/session"), 401, "unauthorized")
    assert me(api.login("ANN@example.test"))["id"] == user["id"]


def test_the_database_never_holds_a_password_or_a_token(api):
    ann = api.signup("ann@example.test")
    token = ann.cookies["smartocr_session"]
    [(password_hash,)] = api.sql("SELECT password_hash FROM password_credentials")
    [(token_hash,)] = api.sql("SELECT token_hash FROM user_sessions")
    assert PASSWORD not in password_hash and token not in token_hash


def test_the_cookie_is_hidden_from_scripts(api):
    response = api.browser().post(
        "/api/v1/auth/signup", json={"name": "A", "email": "a@example.test", "password": PASSWORD}
    )
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_wrong_password_and_unknown_email_get_the_same_answer(api):
    api.signup("ann@example.test")
    client = api.browser()
    wrong = refused(client.post(LOGIN, json={"email": "ann@example.test", "password": "x" * 9}), 401, "invalid_credentials")
    unknown = refused(client.post(LOGIN, json={"email": "no@example.test", "password": "x" * 9}), 401, "invalid_credentials")
    assert wrong["message"] == unknown["message"]


def test_too_many_wrong_passwords_block_even_the_right_one(api):
    api.signup("ann@example.test")
    client = api.browser()
    for _ in range(10):
        refused(client.post(LOGIN, json={"email": "ann@example.test", "password": "x" * 9}), 401, "invalid_credentials")
    refused(client.post(LOGIN, json={"email": "ann@example.test", "password": PASSWORD}), 429, "too_many_attempts")
    api.sql("UPDATE login_events SET at = at - interval '16 minutes'")
    api.login("ann@example.test")


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"name": " ", "email": "a@example.test", "password": PASSWORD}, "name"),
        ({"name": "A", "email": "nobody", "password": PASSWORD}, "email"),
        ({"name": "A", "email": "a@example.test", "password": "short"}, "password"),
        ({"name": "A", "email": "a@example.test"}, "password"),
        ({"name": "A", "email": "a@example.test", "password": PASSWORD, "role": "owner"}, "role"),
    ],
)
def test_signup_checks_every_field(api, body, field):
    error = refused(api.browser().post("/api/v1/auth/signup", json=body), 422, "validation")
    assert list(error["fields"]) == [field]
    assert PASSWORD not in str(error)


def test_one_email_is_one_account(api):
    api.signup("ann@example.test")
    body = {"name": "B", "email": "ANN@example.test", "password": PASSWORD}
    refused(api.browser().post("/api/v1/auth/signup", json=body), 409, "email_taken")


def test_an_expired_session_is_signed_out(api):
    ann = api.signup("ann@example.test")
    api.sql("UPDATE user_sessions SET expires_at = now() - interval '1 second'")
    refused(ann.get("/api/v1/me/profile"), 401, "unauthorized")


def test_another_website_cannot_act_with_the_cookie(api):
    ann = api.signup("ann@example.test")
    refused(ann.post("/api/v1/auth/logout", headers={"origin": "https://evil.example"}), 403, "origin_not_allowed")
    assert me(ann)
    allowed = ann.get("/api/v1/auth/session", headers={"origin": ORIGIN}).headers
    assert allowed["access-control-allow-origin"] == ORIGIN
    foreign = ann.get("/api/v1/auth/session", headers={"origin": "https://evil.example"}).headers
    assert "access-control-allow-origin" not in foreign


def test_the_development_login_cannot_run_in_production():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, app_env="production", development_login=True)
    with pytest.raises(RuntimeError, match="No sign-in is configured"):
        create_app(Settings(_env_file=None))


def test_profile_and_avatar(api):
    ann = api.signup("ann@example.test")
    body = {"name": " Ann Lee ", "display_name": "Ann", "phone": "+855 12 345 678", "job_title": "", "organization": None}
    profile = ok(ann.patch("/api/v1/me/profile", json=body))
    assert (profile["name"], profile["phone"], profile["job_title"]) == ("Ann Lee", "+855 12 345 678", None)
    error = refused(ann.patch("/api/v1/me/profile", json={**body, "phone": "12"}), 422, "validation")
    assert "phone" in error["fields"]

    picture = f"data:image/png;base64,{PNG}"
    assert ok(ann.put("/api/v1/me/avatar", json={"image": picture}))["avatar_url"] == picture
    # The label says PNG but the bytes are something else.
    fake = "data:image/png;base64," + base64.b64encode(b"<svg onload=alert(1)>").decode()
    refused(ann.put("/api/v1/me/avatar", json={"image": fake}), 422, "validation")
    assert ok(ann.delete("/api/v1/me/avatar"))["avatar_url"] is None


def test_preferences_are_saved_per_person_and_all_or_nothing(api):
    ann, bob = api.signup("ann@example.test"), api.signup("bob@example.test")
    url = "/api/v1/me/preferences"
    saved = ok(ann.patch(url, json={"appearance": {"theme": "dark"}, "privacy": {"trashDays": 7}}))
    assert ok(ann.get(url)) == saved
    refused(ann.patch(url, json={"appearance": {"theme": "light", "accent": "pink"}}), 422, "validation")
    assert ok(ann.get(url))["appearance"]["theme"] == "dark"
    assert ok(bob.get(url))["appearance"]["theme"] == "system"
    missing = {"documents": {"defaultFolderId": "00000000-0000-0000-0000-000000000000"}}
    refused(ann.patch(url, json=missing), 422, "validation")


def test_sensitive_changes_need_a_fresh_password_check(api):
    ann = api.signup("ann@example.test")
    change = {"current_password": PASSWORD, "new_password": "another-pass-2"}
    refused(ann.post("/api/v1/me/password", json=change), 401, "reauth_required")
    refused(ann.post("/api/v1/auth/reauthenticate", json={"password": "x" * 9}), 401, "invalid_credentials")
    grant = reauth(ann)
    # A grant belongs to one session: another person cannot use it.
    refused(api.signup("bob@example.test").post("/api/v1/me/password", json=change, headers=grant), 401, "reauth_required")
    api.sql("UPDATE user_sessions SET reauth_expires_at = now() - interval '1 second' WHERE reauth_hash IS NOT NULL")
    refused(ann.post("/api/v1/me/password", json=change, headers=grant), 401, "reauth_required")

    phone = api.login("ann@example.test")
    ok(ann.post("/api/v1/me/password", json=change, headers=reauth(ann)), 204)
    assert me(ann)
    refused(phone.get("/api/v1/auth/session"), 401, "unauthorized")
    refused(api.browser().post(LOGIN, json={"email": "ann@example.test", "password": PASSWORD}), 401, "invalid_credentials")


def test_sessions_can_be_listed_and_ended(api):
    ann, bob = api.signup("ann@example.test"), api.signup("bob@example.test")
    phone, tablet = api.login("ann@example.test"), api.login("ann@example.test")
    view = ok(ann.get("/api/v1/me/security"))
    assert len(view["sessions"]) == 3 and view["sessions"][0]["current"]
    assert view["sessions"][0]["device"] == "Chrome on macOS"
    current = view["sessions"][0]["id"]
    refused(ann.delete(f"/api/v1/me/sessions/{current}"), 422, "validation")
    refused(bob.delete(f"/api/v1/me/sessions/{current}"), 404, "not_found")

    phone_id = next(s["id"] for s in ok(phone.get("/api/v1/me/security"))["sessions"] if s["current"])
    ok(ann.delete(f"/api/v1/me/sessions/{phone_id}"), 204)
    refused(phone.get("/api/v1/auth/session"), 401, "unauthorized")
    assert ok(ann.delete("/api/v1/me/sessions", headers=reauth(ann))) == {"revoked": 1}
    refused(tablet.get("/api/v1/auth/session"), 401, "unauthorized")
    assert me(ann) and me(bob)


def test_email_change_needs_the_code(api):
    ann = api.signup("ann@example.test")
    api.signup("bob@example.test")
    url = "/api/v1/me/email"
    refused(ann.post(url, json={"email": "bob@example.test"}, headers=reauth(ann)), 409, "email_taken")
    sent = ok(ann.post(url, json={"email": "New@example.test"}, headers=reauth(ann)))
    assert me(ann)["email"] == "ann@example.test"
    [(address, _, code)] = api.codes
    assert sent == {"pending_email": address} and address == "new@example.test"
    wrong = "000000" if code != "000000" else "111111"
    refused(ann.post(f"{url}/confirm", json={"code": wrong}), 422, "validation")
    profile = ok(ann.post(f"{url}/confirm", json={"code": code}))
    assert (profile["email"], profile["pending_email"], profile["email_verified"]) == ("new@example.test", None, True)


def test_an_email_code_cannot_be_guessed_forever(api):
    ann = api.signup("ann@example.test")
    sent = ok(ann.post("/api/v1/me/email", json={"email": "new@example.test"}, headers=reauth(ann)))
    [(address, _, code)] = api.codes
    assert sent == {"pending_email": address} and address == "new@example.test"
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(5):
        refused(ann.post("/api/v1/me/email/confirm", json={"code": wrong}), 422, "validation")
    refused(ann.post("/api/v1/me/email/confirm", json={"code": code}), 422, "validation")


def test_deleting_an_account_removes_personal_data_and_frees_the_email(api):
    ann = api.signup("ann@example.test", "Ann")
    ok(ann.patch("/api/v1/me/profile", json={"name": "Ann", "phone": "+855 12 345 678"}))
    body = {"confirm_email": "ann@example.test"}
    refused(ann.request("DELETE", "/api/v1/me", json=body), 401, "reauth_required")
    refused(ann.request("DELETE", "/api/v1/me", json={"confirm_email": "x"}, headers=reauth(ann)), 422, "validation")
    ok(ann.request("DELETE", "/api/v1/me", json=body, headers=reauth(ann)), 204)
    refused(ann.get("/api/v1/auth/session"), 401, "unauthorized")
    assert api.sql("SELECT count(*) FROM user_profiles")[0][0] == 0
    assert api.sql("SELECT count(*) FROM users WHERE email LIKE '%ann%'")[0][0] == 0
    api.signup("ann@example.test")
