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

from pydantic import Field, field_validator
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
