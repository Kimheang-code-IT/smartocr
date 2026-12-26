"""Helpers for the HTTP tests: a real app on the disposable database, one client per browser."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.core.config import Settings
from app.main import create_app

PASSWORD = "synthetic-pass-1"
ORIGIN = "http://localhost:3000"


@dataclass
class Api:
    engine: Engine
    database_url: str
    storage_dir: Path
    clients: list[TestClient] = field(default_factory=list)
    #: What would have been emailed: (address, purpose, code)
    codes: list[tuple[str, str, str]] = field(default_factory=list)

    def __post_init__(self) -> None:
        with patch("app.services.print_code", lambda *sent: self.codes.append(sent)):
            self.app = create_app(
                Settings(
                    _env_file=None, database_url=self.database_url, app_env="development",
                    development_login=True, storage_dir=str(self.storage_dir), frontend_origins=ORIGIN,
                    log_level="warning",
                )
            )

    def browser(self) -> TestClient:
        client = TestClient(self.app, headers={"origin": ORIGIN, "user-agent": "Mozilla/5.0 (Mac OS X) Chrome/1"})
        self.clients.append(client)
        return client

    def signup(self, email: str, name: str = "Test Person") -> TestClient:
        client = self.browser()
        ok(client.post("/api/v1/auth/signup", json={"name": name, "email": email, "password": PASSWORD}), 201)
        return client

    def login(self, email: str) -> TestClient:
        client = self.browser()
        ok(client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}))
        return client

    def member(self, owner: TestClient, email: str, role: str) -> TestClient:
        """Invite somebody into the owner's workspace and let them sign up."""
        ok(owner.post("/api/v1/members", json={"name": email, "email": email, "role": role}), 201)
        return self.signup(email, name=email)

    def sql(self, statement: str, **values):
        with self.engine.begin() as connection:
            result = connection.execute(text(statement), values)
            return result.all() if result.returns_rows else None

    def close(self) -> None:
        for client in self.clients:
            client.close()
        self.app.router.on_shutdown[0]()


def ok(response, status: int = 200):
    assert response.status_code == status, response.text
    return response.json() if response.content else None


def refused(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert error["code"] == code, error
    assert error["request_id"] == response.headers["x-request-id"]
    return error


def me(client: TestClient) -> dict:
    return ok(client.get("/api/v1/auth/session"))["user"]


def reauth(client: TestClient) -> dict[str, str]:
    token = ok(client.post("/api/v1/auth/reauthenticate", json={"password": PASSWORD}))["token"]
    return {"X-Reauth-Token": token}
