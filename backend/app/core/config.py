"""Application settings.

B02 (scoped session strategy) needs a single, explicit source of database
configuration. Values come from process environment variables first, then an
optional ``.env`` file in the current working directory; real secrets are never
committed.

The defaults reproduce the placeholder in the repository root ``.env.example``
so the application fails loudly at connect time rather than silently picking a
different database. They are NOT usable production credentials.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime settings.

    Field names map to upper-case environment variables, e.g. ``database_url``
    reads ``DATABASE_URL``. Unknown variables are ignored so the shared
    ``.env.example`` can grow ahead of the backend.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    database_url: str = Field(
        default="postgresql+psycopg2://smartocr:CHANGE_ME@localhost:5432/smartocr",
        description="SQLAlchemy URL. PostgreSQL only; no SQLite fallback is allowed.",
    )
    db_echo: bool = Field(default=False, description="Log SQL statements (development only).")
    log_level: str = Field(default="info")

    # -- HTTP API (DEC-33) ----------------------------------------------------
    app_env: Literal["development", "production"] = Field(
        default="production",
        description="Anything that is only safe on a developer's computer needs 'development'.",
    )
    development_login: bool = Field(
        default=False, description="Email-and-password login until the OIDC provider is chosen (D4)."
    )
    frontend_origins: str = Field(
        default="http://localhost:3000",
        description="Comma-separated origins that may call the API with the session cookie.",
    )
    storage_dir: str = Field(
        default="",
        description="Folder for uploaded files in development, until the R2 adapter exists.",
    )
    development_ocr_engine: bool = Field(
        default=False,
        description="Let the worker use a placeholder engine that does NOT read the document.",
    )
    # Approved upload limits (design decisions of 2026-12-21); the 50-page limit is
    # checked by the worker, because the API does not open PDF files.
    upload_max_bytes: int = Field(default=20 * 1024 * 1024, ge=1)
    link_signing_key: str = Field(
        default="",
        description="Secret for the short-lived file links. Empty: a new one at every start.",
    )
    link_seconds: int = Field(default=3600, ge=60, description="How long a file link works.")
    batch_max_items: int = Field(default=100, ge=1)
    ocr_max_attempts: int = Field(default=3, ge=1)
    # The number the frontend shows; plans with other limits do not exist yet.
    api_monthly_requests: int = Field(default=500, ge=1)

    @property
    def origins(self) -> list[str]:
        return [origin.strip().rstrip("/") for origin in self.frontend_origins.split(",") if origin.strip()]

    @model_validator(mode="after")
    def _development_features_stay_in_development(self) -> Settings:
        if self.app_env != "development" and (
            self.development_login or self.development_ocr_engine or self.storage_dir
        ):
            raise ValueError(
                "DEVELOPMENT_LOGIN, DEVELOPMENT_OCR_ENGINE and STORAGE_DIR are for development "
                "only; set APP_ENV=development or remove them"
            )
        return self

    @field_validator("database_url")
    @classmethod
    def _must_be_postgresql(cls, value: str) -> str:
        if not value.startswith("postgresql"):
            raise ValueError(
                "DATABASE_URL must be a PostgreSQL URL (postgresql+psycopg2://...); "
                "the project must not silently fall back to another database."
            )
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the process-wide settings object (read-only, cached)."""

    return Settings()
