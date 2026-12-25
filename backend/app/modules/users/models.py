"""Users, accounts, roles and memberships — ORM models (B03, PROVISIONAL).

Ownership note (R-08): the `users` *business module* belongs to Kimheang; the
PostgreSQL/SQLAlchemy layer belongs to Vongvechika. These models were written
by the data-layer workstream for review and must not be treated as an approved
identity contract. D4 (OIDC provider) is still open, so `oidc_subject` is a
candidate column, not a decision.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    LargeBinary,
    PrimaryKeyConstraint,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import TimestampMixin

PERMISSION_ACTIONS = ("view", "create", "edit", "delete", "submit", "cancel", "archive")
MEMBERSHIP_STATUSES = ("active", "invited", "disabled")
PLATFORM_ROLES = ("super_admin", "admin")


class Account(TimestampMixin, Base):
    __tablename__ = "accounts"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (
        CheckConstraint("length(btrim(name)) > 0", name="name_not_blank"),
    )


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    oidc_subject: Mapped[str] = mapped_column(Text, nullable=False)
    # DEC-29 / Kimheang review #2: identity is (issuer, subject); the subject
    # alone is not assumed globally unique. Required (DEC-31): UNIQUE treats NULLs
    # as different, so an empty issuer would allow a duplicate subject.
    oidc_issuer: Mapped[str] = mapped_column(Text, nullable=False)
    email: Mapped[str] = mapped_column(Text, nullable=False)
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[str | None] = mapped_column(Text, nullable=True)
    disabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # DEC-33: SmartOCR staff role, separate from every workspace role. A workspace
    # owner has NULL here, so owning a workspace never opens the admin portal.
    platform_role: Mapped[str | None] = mapped_column(Text, nullable=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    # A deleted account keeps its row (documents and the audit trail point to
    # it) but loses its name, email, password and sessions.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("oidc_issuer", "oidc_subject", name="uq_users_oidc_issuer_oidc_subject"),
        # Case-insensitive email uniqueness; PostgreSQL allows an expression
        # index but not a UNIQUE constraint here.
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
        CheckConstraint("position('@' IN email) > 1", name="email_shape"),
        CheckConstraint(
            "platform_role IS NULL OR platform_role IN ('super_admin','admin')", name="platform_role"
        ),
    )


class Role(TimestampMixin, Base):
    __tablename__ = "roles"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("accounts.id", ondelete="RESTRICT", name="fk_roles_account_id_accounts"), nullable=True
    )
    key: Mapped[str] = mapped_column(Text, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    __table_args__ = (
        # Referenced by memberships' composite FK (DEC-29 / review #11).
        UniqueConstraint("id", "account_id", name="uq_roles_id_account_id"),
        # Review #12: case-insensitive workspace role keys, consistently.
        Index(
            "uq_roles_account_id_lower_key",
            "account_id",
            text("lower(key)"),
            unique=True,
            postgresql_where=text("account_id IS NOT NULL"),
        ),
        # NULL account_id means "system role"; NULLs are distinct in a normal
        # UNIQUE constraint, so a partial index is required (F-A04-02).
        Index(
            "uq_roles_system_key",
            text("lower(key)"),
            unique=True,
            postgresql_where=text("account_id IS NULL"),
        ),
        CheckConstraint("length(btrim(key)) > 0", name="key_not_blank"),
    )


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("roles.id", ondelete="CASCADE", name="fk_role_permissions_role_id_roles"), nullable=False
    )
    resource_type: Mapped[str] = mapped_column(Text, nullable=False)
    action: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (
        PrimaryKeyConstraint("role_id", "resource_type", "action", name="pk_role_permissions"),
        CheckConstraint("length(btrim(resource_type)) > 0", name="resource_type_not_blank"),
        CheckConstraint(
            "action IN ('view','create','edit','delete','submit','cancel','archive')",
            name="action",
        ),
    )


class Membership(TimestampMixin, Base):
    __tablename__ = "memberships"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="RESTRICT", name="fk_memberships_user_id_users"), nullable=False
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("accounts.id", ondelete="RESTRICT", name="fk_memberships_account_id_accounts"), nullable=False
    )
    role_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'active'"))

    __table_args__ = (
        PrimaryKeyConstraint("user_id", "account_id", name="pk_memberships"),
        # Review #11: a membership's role must belong to the same account.
        # System/platform roles have account_id NULL, so they cannot be assigned
        # to a workspace membership (platform roles stay separate).
        ForeignKeyConstraint(
            ["role_id", "account_id"],
            ["roles.id", "roles.account_id"],
            ondelete="RESTRICT",
            name="fk_memberships_role_id_account_id_roles",
        ),
        CheckConstraint(
            "status IN ('active','invited','disabled')",
            name="status",
        ),
    )


class UserProfile(TimestampMixin, Base):
    """Optional details from Settings > Profile (DEC-33). ``users.display_name``
    stays the full name; ``preferred_name`` is the short name shown in the UI."""

    __tablename__ = "user_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE", name="fk_user_profiles_user_id_users"), primary_key=True
    )
    preferred_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    organization: Mapped[str | None] = mapped_column(Text, nullable=True)
    avatar_mime: Mapped[str | None] = mapped_column(Text, nullable=True)
    avatar_bytes: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)

    __table_args__ = (
        CheckConstraint("(avatar_mime IS NULL) = (avatar_bytes IS NULL)", name="avatar_all_or_none"),
    )


class UserPreferences(Base):
    """One JSON document per user (DEC-33). ``preferences.py`` checks every
    value before it is saved, so the database only stores the document."""

    __tablename__ = "user_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE", name="fk_user_preferences_user_id_users"), primary_key=True
    )
    version: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    data: Mapped[dict] = mapped_column(JSONB, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
