"""Tables for the DEVELOPMENT login (DEC-33).

The team has not chosen its OIDC provider yet (D4). Until then the frontend's
email-and-password form needs something to talk to, so these tables hold a
password hash and the browser sessions. When the provider is chosen,
``password_credentials`` can be dropped; ``user_sessions`` can stay, because an
OIDC login also ends in a server-side session.

No secret is stored: passwords are scrypt hashes, and session, re-check and
email codes are SHA-256 hashes.

Status: AI-drafted under ``DEC-33``; the owner's review and Kimheang's security
review are pending.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import CreatedAtMixin, TimestampMixin


def _user_fk(table: str) -> ForeignKey:
    return ForeignKey("users.id", ondelete="CASCADE", name=f"fk_{table}_user_id_users")


class PasswordCredential(TimestampMixin, Base):
    __tablename__ = "password_credentials"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, _user_fk("password_credentials"), primary_key=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)


class UserSession(CreatedAtMixin, Base):
    """One signed-in browser. The cookie holds a random token; only its hash is here."""

    __tablename__ = "user_sessions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, _user_fk("user_sessions"), nullable=False)
    token_hash: Mapped[str] = mapped_column(Text, nullable=False)
    #: The open workspace; ``NULL`` means the person's first one.
    active_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("accounts.id", ondelete="SET NULL", name="fk_user_sessions_active_account_id_accounts"),
        nullable=True,
    )
    device: Mapped[str] = mapped_column(Text, nullable=False)
    last_active_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # A fresh password check, needed for sensitive changes (5 minutes).
    reauth_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    reauth_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("token_hash", name="uq_user_sessions_token_hash"),
        CheckConstraint("(reauth_hash IS NULL) = (reauth_expires_at IS NULL)", name="reauth_all_or_none"),
        Index("ix_user_sessions_user_id", "user_id"),
    )


class LoginEvent(Base):
    """Sign-in history shown in Settings, and the source of the attempt limit."""

    __tablename__ = "login_events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, _user_fk("login_events"), nullable=False)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    device: Mapped[str] = mapped_column(Text, nullable=False)
    success: Mapped[bool] = mapped_column(Boolean, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (Index("ix_login_events_user_id_at", "user_id", "at"),)


class EmailChange(CreatedAtMixin, Base):
    """A new address waiting for its code. The old address stays active until then."""

    __tablename__ = "email_changes"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, _user_fk("email_changes"), primary_key=True)
    new_email: Mapped[str] = mapped_column(Text, nullable=False)
    code_hash: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    failed_attempts: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default=text("0"))


class PasswordReset(CreatedAtMixin, Base):
    """A code to choose a new password. One per person; a new request replaces it."""

    __tablename__ = "password_resets"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, _user_fk("password_resets"), primary_key=True)
    code_hash: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    failed_attempts: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default=text("0"))
