"""Settings of the signed-in person: profile, preferences, security (DEC-33).

Every method works on ``who`` only. No method takes a user id, so one person can
never read or change another person's settings through this service.

Status: AI-drafted under ``DEC-33``; the owner's review is pending.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.ai_assistant.models import AssistantThread
from app.modules.audit.recorder import change, record_audit
from app.modules.auth.context import SignedIn
from app.modules.auth.models import EmailChange, LoginEvent, PasswordCredential, UserSession
from app.modules.auth.passwords import hash_password, token_hash, verify_password
from app.modules.auth.service import require_reauth, revoke_sessions, seconds_from_now
from app.modules.developer_api.key_service import revoke_keys_of
from app.modules.documents.models import Folder
from app.modules.users import validation as v
from app.modules.users.member_service import lock_active_owners
from app.modules.users.models import Membership, Role, User, UserPreferences, UserProfile
from app.modules.users.platform_service import lock_super_admins
from app.modules.users.preferences import VERSION, merge_preferences, stored_or_default
from app.shared.mail import SendCode
from app.shared.errors import AuthenticationRequired, Conflict, ResourceNotFound, ValidationFailed

EMAIL_CODE_SECONDS = 15 * 60
MAX_CODE_ATTEMPTS = 5


@dataclass(frozen=True, slots=True)
class ProfileView:
    user: User
    profile: UserProfile | None
    pending_email: str | None


@dataclass(frozen=True, slots=True)
class SecurityView:
    email_verified: bool
    pending_email: str | None
    has_password: bool
    sessions: list[UserSession]
    logins: list[LoginEvent]


class AccountSettingsService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], send_code: SendCode) -> None:
        self._uow_factory = uow_factory
        self._send_code = send_code

    # -- profile ---------------------------------------------------------------

    def profile(self, who: SignedIn) -> ProfileView:
        with self._uow_factory() as uow:
            return _profile(uow.session, who.user_id)

    def update_profile(
        self,
        who: SignedIn,
        *,
        name: str,
        preferred_name: str | None,
        phone: str | None,
        position: str | None,
        organization: str | None,
    ) -> ProfileView:
        name = v.clean_name(name)
        position = v.clean_optional("job_title", position, 80, "job title")
        extras = {
            "preferred_name": v.clean_optional("display_name", preferred_name, 40, "display name"),
            "phone": v.clean_phone(phone),
            "organization": v.clean_optional("organization", organization, 80, "organization"),
        }
        with self._uow_factory() as uow:
            session = uow.session
            user = session.get_one(User, who.user_id)
            user.display_name, user.position = name, position
            _save_profile(session, who.user_id, extras)
            # Only field names: a phone number does not belong in the audit trail.
            self._audit(session, who, "Update", "Updated their profile", changes=[change("Profile")])
            return _profile(session, who.user_id)

    def set_avatar(self, who: SignedIn, data_url: str) -> ProfileView:
        mime, data = v.decode_avatar(data_url)
        with self._uow_factory() as uow:
            _save_profile(uow.session, who.user_id, {"avatar_mime": mime, "avatar_bytes": data})
            return _profile(uow.session, who.user_id)

    def remove_avatar(self, who: SignedIn) -> ProfileView:
        with self._uow_factory() as uow:
            _save_profile(uow.session, who.user_id, {"avatar_mime": None, "avatar_bytes": None})
            return _profile(uow.session, who.user_id)

    # -- preferences -------------------------------------------------------------

    def preferences(self, who: SignedIn) -> dict[str, Any]:
        with self._uow_factory() as uow:
            return load_preferences(uow.session, who.user_id)

    def update_preferences(self, who: SignedIn, patch: Mapping[str, Any]) -> dict[str, Any]:
        with self._uow_factory() as uow:
            session = uow.session
            # Two tabs saving at once: the second one waits and merges into the first.
            session.execute(select(User.id).where(User.id == who.user_id).with_for_update())
            value, rejected = merge_preferences(load_preferences(session, who.user_id), patch)
            folder = patch.get("documents", {}).get("defaultFolderId") if not rejected else None
            if folder and not _active_folder(session, who, folder):
                rejected.append("documents.defaultFolderId")
            if rejected:
                raise ValidationFailed(
                    f"These settings have invalid values and were not saved: {', '.join(rejected)}.",
                    details={"fields": rejected},
                )
            session.execute(
                pg_insert(UserPreferences)
                .values(user_id=who.user_id, version=VERSION, data=value)
                .on_conflict_do_update(
                    index_elements=[UserPreferences.user_id],
                    set_={"version": VERSION, "data": value, "updated_at": func.now()},
                )
            )
            return value

    # -- email -----------------------------------------------------------------------

    def request_email_change(self, who: SignedIn, email: str, reauth: str | None) -> str:
        """Sends a code to the new address, which is not used before the code comes back."""
        new_email = v.clean_email(email)
        code = f"{secrets.randbelow(1_000_000):06d}"
        with self._uow_factory() as uow:
            session = uow.session
            require_reauth(session, who, reauth)
            if new_email == who.email.lower():
                raise v.invalid("email", "That's already your email address.")
            if _email_used(session, new_email):
                raise _email_conflict()
            values = {
                "new_email": new_email,
                "code_hash": token_hash(code),
                "expires_at": seconds_from_now(EMAIL_CODE_SECONDS),
                "failed_attempts": 0,
            }
            session.execute(
                pg_insert(EmailChange)
                .values(user_id=who.user_id, **values)
                .on_conflict_do_update(index_elements=[EmailChange.user_id], set_=values)
            )
        self._send_code(new_email, "Email change", code)
        return new_email

    def confirm_email_change(self, who: SignedIn, code: str) -> ProfileView:
        wrong_code = False
        try:
            with self._uow_factory() as uow:
                session = uow.session
                pending = session.scalar(
                    select(EmailChange)
                    .where(EmailChange.user_id == who.user_id, EmailChange.expires_at > func.now())
                    .with_for_update()
                )
                if pending is None or pending.failed_attempts >= MAX_CODE_ATTEMPTS:
                    raise v.invalid(
                        "code", "There's no pending email change, or the code expired. Start again."
                    )
                if token_hash(code.strip()) != pending.code_hash:
                    pending.failed_attempts += 1
                    wrong_code = True
                else:
                    user = session.get_one(User, who.user_id)
                    before, user.email = user.email, pending.new_email
                    user.email_verified = True
                    session.delete(pending)
                    session.flush()
                    self._audit(
                        session, who, "Update", "Changed their email address",
                        changes=[change("Email", before, user.email)], severity="warning",
                    )
                    return _profile(session, who.user_id)
        except IntegrityError:
            raise _email_conflict() from None
        assert wrong_code
        raise v.invalid("code", "That code isn't right.")

    def cancel_email_change(self, who: SignedIn) -> ProfileView:
        with self._uow_factory() as uow:
            pending = uow.session.get(EmailChange, who.user_id)
            if pending is not None:
                uow.session.delete(pending)
                uow.session.flush()
            return _profile(uow.session, who.user_id)

    # -- security -------------------------------------------------------------------

    def security(self, who: SignedIn) -> SecurityView:
        with self._uow_factory() as uow:
            session = uow.session
            view = _profile(session, who.user_id)
            sessions = session.scalars(
                select(UserSession)
                .where(
                    UserSession.user_id == who.user_id,
                    UserSession.revoked_at.is_(None),
                    UserSession.expires_at > func.now(),
                )
                .order_by((UserSession.id == who.session_id).desc(), UserSession.last_active_at.desc())
            ).all()
            logins = session.scalars(
                select(LoginEvent)
                .where(LoginEvent.user_id == who.user_id)
                .order_by(LoginEvent.at.desc(), LoginEvent.id)
                .limit(20)
            ).all()
            return SecurityView(
                email_verified=view.user.email_verified,
                pending_email=view.pending_email,
                has_password=session.get(PasswordCredential, who.user_id) is not None,
                sessions=list(sessions),
                logins=list(logins),
            )

    def change_password(self, who: SignedIn, current: str, new: str, reauth: str | None) -> None:
        with self._uow_factory() as uow:
            session = uow.session
            require_reauth(session, who, reauth)
            stored = session.get(PasswordCredential, who.user_id)
            if stored is None or not verify_password(current, stored.password_hash):
                raise AuthenticationRequired(
                    "Your current password isn't right.", details={"reason": "invalid_credentials"}
                )
            stored.password_hash = hash_password(v.check_new_password(new))
            revoke_sessions(session, UserSession.user_id == who.user_id, UserSession.id != who.session_id)
            self._audit(session, who, "Update", "Changed their password", severity="warning")

    def revoke_session(self, who: SignedIn, session_id: uuid.UUID) -> None:
        if session_id == who.session_id:
            raise ValidationFailed("This is your current session. Use Sign out instead.")
        with self._uow_factory() as uow:
            ended = revoke_sessions(
                uow.session, UserSession.user_id == who.user_id, UserSession.id == session_id
            )
            if not ended:
                raise ResourceNotFound("session")
            self._audit(uow.session, who, "Revoke", "Signed out another device")

    def revoke_other_sessions(self, who: SignedIn, reauth: str | None) -> int:
        with self._uow_factory() as uow:
            require_reauth(uow.session, who, reauth)
            ended = revoke_sessions(
                uow.session, UserSession.user_id == who.user_id, UserSession.id != who.session_id
            )
            self._audit(uow.session, who, "Revoke", f"Signed out {ended} other device(s)")
            return ended

    # -- closing the account ------------------------------------------------------------

    def delete_account(self, who: SignedIn, confirm_email: str, reauth: str | None) -> None:
        """Remove the person's data and access. The user row stays without a name or
        address, because workspace documents and the audit trail refer to it."""
        with self._uow_factory() as uow:
            session = uow.session
            require_reauth(session, who, reauth)
            if confirm_email.strip().lower() != who.email.lower():
                raise v.invalid("confirm_email", "Type your email address exactly to confirm.")
            self._refuse_if_last(session, who)
            self._audit(
                session, who, "Delete", f"{who.email} deleted their own account", severity="critical"
            )
            for table in (UserProfile, UserPreferences, PasswordCredential, EmailChange):
                row = session.get(table, who.user_id)
                if row is not None:
                    session.delete(row)
            session.execute(delete(AssistantThread).where(AssistantThread.user_id == who.user_id))
            revoke_sessions(session, UserSession.user_id == who.user_id)
            revoke_keys_of(session, who.user_id)
            session.execute(
                update(Membership)
                .where(Membership.user_id == who.user_id)
                .values(status="disabled", updated_at=func.now())
            )
            user = session.get_one(User, who.user_id)
            user.email = f"deleted-{user.id}@deleted.invalid"
            user.display_name, user.position, user.platform_role = "Deleted user", None, None
            user.oidc_subject = f"deleted-{user.id}"
            user.disabled, user.deleted_at = True, func.now()

    @staticmethod
    def _refuse_if_last(session: Session, who: SignedIn) -> None:
        owned = session.scalars(
            select(Membership.account_id)
            .join(Role, Role.id == Membership.role_id)
            .where(Membership.user_id == who.user_id, Membership.status == "active", Role.key == "owner")
        ).all()
        for account_id in owned:
            others = session.scalar(
                select(func.count())
                .select_from(Membership)
                .where(
                    Membership.account_id == account_id,
                    Membership.user_id != who.user_id,
                    Membership.status != "disabled",
                )
            )
            # Somebody alone in their own workspace may always leave.
            if others and lock_active_owners(session, account_id) <= 1:
                raise Conflict(
                    "You're the workspace's only owner. Make another member an owner before "
                    "deleting your account.",
                    details={"reason": "last_owner"},
                )
        if who.platform_role == "super_admin" and lock_super_admins(session) <= 1:
            raise Conflict(
                "You're the last super admin. Assign another super admin first.",
                details={"reason": "last_super_admin"},
            )

    @staticmethod
    def _audit(session: Session, who: SignedIn, action: str, details: str, **extra: Any) -> None:
        """Personal changes are platform entries: other workspace members do not see them."""
        record_audit(
            session, actor_user_id=who.user_id, request_id=who.request.request_id, ip=who.request.ip,
            scope="platform", account_id=who.account_id, action=action, target_type="User",
            target_id=who.user_id, resource=who.email, details=details, **extra,
        )


def load_preferences(session: Session, user_id: uuid.UUID) -> dict[str, Any]:
    saved = session.scalar(select(UserPreferences.data).where(UserPreferences.user_id == user_id))
    return stored_or_default(saved)


def _profile(session: Session, user_id: uuid.UUID) -> ProfileView:
    session.flush()
    pending = session.scalar(
        select(EmailChange.new_email).where(
            EmailChange.user_id == user_id, EmailChange.expires_at > func.now()
        )
    )
    profile = session.scalar(
        select(UserProfile).where(UserProfile.user_id == user_id).execution_options(populate_existing=True)
    )
    user = session.get_one(User, user_id)
    session.refresh(user)
    return ProfileView(user=user, profile=profile, pending_email=pending)


def _save_profile(session: Session, user_id: uuid.UUID, values: dict[str, Any]) -> None:
    session.execute(
        pg_insert(UserProfile)
        .values(user_id=user_id, **values)
        .on_conflict_do_update(index_elements=[UserProfile.user_id], set_={**values, "updated_at": func.now()})
    )


def _active_folder(session: Session, who: SignedIn, folder: str) -> bool:
    try:
        folder_id = uuid.UUID(folder)
    except ValueError:
        return False
    return session.scalar(
        select(Folder.id).where(
            Folder.id == folder_id, Folder.account_id == who.account_id, Folder.trashed_at.is_(None)
        )
    ) is not None


def _email_used(session: Session, email: str) -> bool:
    return session.scalar(select(User.id).where(func.lower(User.email) == email)) is not None


def _email_conflict() -> Conflict:
    return Conflict("Another account already uses this email.", details={"reason": "email_taken"})
