"""Sign in, sign up, sessions and password re-check: the DEVELOPMENT login (DEC-33).

It gives the frontend's login form a working server until the team chooses its
OIDC provider (D4). ``create_app`` refuses to start it outside development, so it
cannot reach the public site by accident.

How a session works: the browser gets a long random token in an HttpOnly cookie;
the database keeps only the token's hash. Every request looks the session up, so
signing out, a suspension or a role change takes effect at once.

Known limits, all because no email can be sent yet: an address is not proved to
belong to the person who types it, and an invited member joins by signing up with
the invited address.

Status: AI-drafted under ``DEC-33``; the owner's line-by-line review and
Kimheang's security review are pending.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_audit
from app.modules.auth.context import RequestInfo, SignedIn
from app.modules.auth.models import LoginEvent, PasswordCredential, UserSession
from app.modules.auth.passwords import DUMMY_HASH, hash_password, new_token, token_hash, verify_password
from app.modules.users.models import Account, Membership, Role, User
from app.modules.users.roles import add_workspace
from app.modules.users.validation import check_new_password, clean_email, clean_name
from app.shared.errors import AuthenticationRequired, Conflict, PermissionDenied, TooManyAttempts

#: Marks users created by this login, so they can be told apart from OIDC users.
DEV_ISSUER = "urn:smartocr:development-login"

_WRONG = "That email or password isn't right."
_SUSPENDED = "This account is suspended. Contact your administrator."


@dataclass(frozen=True, slots=True)
class LoginPolicy:
    """Development values; Kimheang's security review decides the real ones."""

    session_seconds: float = 7 * 24 * 3600
    reauth_seconds: float = 5 * 60
    max_failures: int = 10
    failure_window_seconds: float = 15 * 60


def seconds_from_now(seconds: float):
    return func.now() + func.make_interval(0, 0, 0, 0, 0, 0, seconds)


class AuthService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], policy: LoginPolicy = LoginPolicy()) -> None:
        self._uow_factory = uow_factory
        self._policy = policy

    # -- signing in and out ------------------------------------------------------

    def login(self, email: str, password: str, request: RequestInfo) -> tuple[str, SignedIn]:
        """Returns the cookie token and the session. Unknown email and wrong
        password give the same answer."""
        failure: Exception | None = None
        token = ""
        with self._uow_factory() as uow:
            session = uow.session
            user = _user_by_email(session, email)
            if user is not None and self._too_many_failures(session, user.id):
                failure = TooManyAttempts("Too many attempts. Wait 15 minutes and try again.")
            elif not self._password_matches(session, user, password):
                failure = AuthenticationRequired(_WRONG, details={"reason": "invalid_credentials"})
                if user is not None:
                    _login_event(session, user.id, request, reason="Wrong password")
            elif user.disabled:
                failure = PermissionDenied(_SUSPENDED, details={"reason": "account_suspended"})
                _login_event(session, user.id, request, reason="Account suspended")
            else:
                token = self._start_session(session, user, request)
        # Raised after the commit; inside the block it would undo the login event.
        if failure is not None:
            raise failure
        return token, self.authenticate(token, request)

    def signup(self, name: str, email: str, password: str, request: RequestInfo) -> tuple[str, SignedIn]:
        clean, address = clean_name(name), clean_email(email)
        password_hash = hash_password(check_new_password(password))
        try:
            with self._uow_factory() as uow:
                session = uow.session
                user = _user_by_email(session, address)
                if user is None:
                    user = _new_user_with_workspace(session, clean, address)
                    details = f"{address} signed up"
                elif session.get(PasswordCredential, user.id) is None and not user.disabled:
                    _accept_invitations(session, user, clean)
                    details = f"{address} accepted an invitation"
                else:
                    raise _email_taken()
                session.add(PasswordCredential(user_id=user.id, password_hash=password_hash))
                session.flush()
                token = self._start_session(session, user, request)
                record_audit(
                    session, actor_user_id=user.id, request_id=request.request_id, ip=request.ip,
                    scope="platform", action="Create", target_type="User", target_id=user.id,
                    resource=address, details=details,
                )
        except IntegrityError:
            # Two sign-ups with one address at the same moment.
            raise _email_taken() from None
        return token, self.authenticate(token, request)

    def logout(self, who: SignedIn) -> None:
        with self._uow_factory() as uow:
            revoke_sessions(uow.session, UserSession.id == who.session_id)

    # -- every request -----------------------------------------------------------

    def authenticate(self, token: str | None, request: RequestInfo) -> SignedIn:
        """Turn the cookie into a person, or raise ``AuthenticationRequired``."""
        if not token:
            raise _signed_out()
        with self._uow_factory() as uow:
            session = uow.session
            found = session.execute(
                select(UserSession, User)
                .join(User, User.id == UserSession.user_id)
                .where(
                    UserSession.token_hash == token_hash(token),
                    UserSession.revoked_at.is_(None),
                    UserSession.expires_at > func.now(),
                    User.disabled.is_(False),
                    User.deleted_at.is_(None),
                )
            ).one_or_none()
            if found is None:
                raise _signed_out()
            current, user = found
            # At most one write per minute, not one per request.
            session.execute(
                update(UserSession)
                .where(UserSession.id == current.id, UserSession.last_active_at < seconds_from_now(-60))
                .values(last_active_at=func.now())
            )
            workspace = session.execute(
                select(Account.id, Account.name, Role.key)
                .join(Membership, Membership.account_id == Account.id)
                .join(Role, Role.id == Membership.role_id)
                .where(Membership.user_id == user.id, Membership.status == "active")
                # The workspace chosen in this browser, as long as the person may still open it.
                .order_by(
                    Account.id.is_not_distinct_from(current.active_account_id).desc(),
                    Membership.created_at, Account.id,
                )
                .limit(1)
            ).one_or_none()
            return SignedIn(
                session_id=current.id,
                signed_in_at=current.created_at,
                user_id=user.id,
                name=user.display_name,
                email=user.email,
                position=user.position,
                platform_role=user.platform_role,
                account_id=workspace.id if workspace else None,
                account_name=workspace.name if workspace else None,
                role=workspace.key if workspace else None,
                request=request,
            )

    # -- password re-check for sensitive changes -----------------------------------

    def reauthenticate(self, who: SignedIn, password: str) -> tuple[str, datetime]:
        failure: Exception | None = None
        token = new_token()
        with self._uow_factory() as uow:
            session = uow.session
            user = session.get_one(User, who.user_id)
            if self._too_many_failures(session, user.id):
                failure = TooManyAttempts("Too many attempts. Wait 15 minutes and try again.")
            elif not self._password_matches(session, user, password):
                failure = AuthenticationRequired(
                    "That password isn't right.", details={"reason": "invalid_credentials"}
                )
                _login_event(session, user.id, who.request, reason="Wrong password (confirmation)")
            else:
                expires_at = session.execute(
                    update(UserSession)
                    .where(UserSession.id == who.session_id)
                    .values(
                        reauth_hash=token_hash(token),
                        reauth_expires_at=seconds_from_now(self._policy.reauth_seconds),
                    )
                    .returning(UserSession.reauth_expires_at)
                ).scalar_one()
        if failure is not None:
            raise failure
        return token, expires_at

    # -- helpers -------------------------------------------------------------------

    def _too_many_failures(self, session: Session, user_id: uuid.UUID) -> bool:
        failures = session.scalar(
            select(func.count())
            .select_from(LoginEvent)
            .where(
                LoginEvent.user_id == user_id,
                LoginEvent.success.is_(False),
                LoginEvent.at > seconds_from_now(-self._policy.failure_window_seconds),
            )
        )
        return (failures or 0) >= self._policy.max_failures

    @staticmethod
    def _password_matches(session: Session, user: User | None, password: str) -> bool:
        stored = session.get(PasswordCredential, user.id) if user is not None else None
        matches = verify_password(password, stored.password_hash if stored else DUMMY_HASH)
        return matches and stored is not None

    def _start_session(self, session: Session, user: User, request: RequestInfo) -> str:
        token = new_token()
        session.add(
            UserSession(
                user_id=user.id,
                token_hash=token_hash(token),
                device=request.device,
                expires_at=seconds_from_now(self._policy.session_seconds),
            )
        )
        _login_event(session, user.id, request)
        user.last_login_at = func.now()
        session.flush()
        return token


def require_reauth(session: Session, who: SignedIn, token: str | None) -> None:
    """Sensitive changes need a password check from the last few minutes."""
    valid = token and session.scalar(
        select(UserSession.id).where(
            UserSession.id == who.session_id,
            UserSession.reauth_hash == token_hash(token),
            UserSession.reauth_expires_at > func.now(),
        )
    )
    if not valid:
        raise AuthenticationRequired(
            "Confirm your password to continue.", details={"reason": "reauth_required"}
        )


def revoke_sessions(session: Session, *conditions) -> int:
    """End the matching sessions; returns how many were still open."""
    return session.execute(
        update(UserSession)
        .where(UserSession.revoked_at.is_(None), UserSession.expires_at > func.now(), *conditions)
        .values(revoked_at=func.now())
        .execution_options(synchronize_session=False)
    ).rowcount


def _signed_out() -> AuthenticationRequired:
    return AuthenticationRequired("Sign in to continue.")


def _email_taken() -> Conflict:
    return Conflict("An account with this email already exists.", details={"reason": "email_taken"})


def _user_by_email(session: Session, email: str) -> User | None:
    return session.scalar(
        select(User).where(func.lower(User.email) == email.strip().lower(), User.deleted_at.is_(None))
    )


def _login_event(session: Session, user_id: uuid.UUID, request: RequestInfo, *, reason: str | None = None) -> None:
    session.add(LoginEvent(user_id=user_id, device=request.device, success=reason is None, reason=reason))


def _new_user_with_workspace(session: Session, name: str, email: str) -> User:
    """A new person starts as the owner of their own workspace."""
    user = User(oidc_issuer=DEV_ISSUER, oidc_subject=str(uuid.uuid4()), email=email, display_name=name)
    session.add(user)
    session.flush()
    add_workspace(session, user.id, f"{name}'s workspace")
    return user


def _accept_invitations(session: Session, user: User, name: str) -> None:
    user.display_name = name
    session.execute(
        update(Membership)
        .where(Membership.user_id == user.id, Membership.status == "invited")
        .values(status="active", updated_at=func.now())
    )
