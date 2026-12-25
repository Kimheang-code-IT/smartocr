"""A forgotten password: a code by email, then a new password (DEC-35).

Nobody can find out here whether an address has an account: asking for a code and
typing a wrong one get the same answers for every address.

Status: AI-drafted under ``DEC-35``; the owner's review and Kimheang's security
review are pending.
"""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_audit
from app.modules.auth.context import RequestInfo
from app.modules.auth.models import LoginEvent, PasswordCredential, PasswordReset, UserSession
from app.modules.auth.passwords import hash_password, token_hash
from app.modules.auth.service import revoke_sessions, seconds_from_now
from app.modules.users import validation as v
from app.modules.users.models import User
from app.shared.errors import TooManyAttempts
from app.shared.mail import SendCode

WRONG_CODE = "Wrong password reset code"


@dataclass(frozen=True, slots=True)
class ResetPolicy:
    """Development values; Kimheang's security review decides the real ones."""

    code_seconds: float = 15 * 60
    max_attempts: int = 5
    #: A second request in this time sends nothing; the first code still works.
    resend_seconds: float = 60
    #: Over all codes together, so new codes don't give endless new guesses.
    max_wrong_per_day: int = 20


class PasswordResetService:
    def __init__(
        self, *, uow_factory: Callable[[], UnitOfWork], send_code: SendCode, policy: ResetPolicy = ResetPolicy()
    ) -> None:
        self._uow_factory = uow_factory
        self._send_code = send_code
        self._policy = policy

    def request(self, email: str, request: RequestInfo) -> None:
        address = v.clean_email(email)
        code = f"{secrets.randbelow(1_000_000):06d}"
        with self._uow_factory() as uow:
            session = uow.session
            user = _user_with_password(session, address)
            if user is None:
                return
            values = {
                "code_hash": token_hash(code), "failed_attempts": 0, "created_at": func.now(),
                "expires_at": seconds_from_now(self._policy.code_seconds),
            }
            stored = session.scalar(
                pg_insert(PasswordReset)
                .values(user_id=user.id, **values)
                .on_conflict_do_update(
                    index_elements=[PasswordReset.user_id], set_=values,
                    where=PasswordReset.created_at < seconds_from_now(-self._policy.resend_seconds),
                )
                .returning(PasswordReset.user_id)
            )
            if stored is None:
                return
            _audit(session, user, request, "Asked for a password reset code")
        self._send_code(address, "Password reset", code)

    def confirm(self, email: str, code: str, password: str, request: RequestInfo) -> None:
        address = v.clean_email(email)
        password_hash = hash_password(v.check_new_password(password))
        failure: Exception | None = None
        with self._uow_factory() as uow:
            session = uow.session
            user = _user_with_password(session, address)
            pending = user and session.get(PasswordReset, user.id, with_for_update=True)
            if user and self._too_many_wrong(session, user):
                failure = TooManyAttempts("Too many attempts. Try again tomorrow.")
            elif not pending or not self._usable(session, pending) or token_hash(code.strip()) != pending.code_hash:
                failure = v.invalid("code", "That code isn't right, or it no longer works. Check it or get a new one.")
                if pending:
                    pending.failed_attempts += 1
                    session.add(LoginEvent(user_id=user.id, device=request.device, success=False, reason=WRONG_CODE))
            else:
                session.get_one(PasswordCredential, user.id).password_hash = password_hash
                session.delete(pending)
                revoke_sessions(session, UserSession.user_id == user.id)
                _audit(session, user, request, "Chose a new password with a reset code", severity="warning")
        # Raised after the commit; inside the block it would undo the counting.
        if failure is not None:
            raise failure

    def _usable(self, session: Session, pending: PasswordReset) -> bool:
        fresh = session.scalar(select(func.now() < pending.expires_at))
        return bool(fresh) and pending.failed_attempts < self._policy.max_attempts

    def _too_many_wrong(self, session: Session, user: User) -> bool:
        wrong = session.scalar(
            select(func.count()).select_from(LoginEvent).where(
                LoginEvent.user_id == user.id, LoginEvent.reason == WRONG_CODE,
                LoginEvent.at > seconds_from_now(-24 * 3600),
            )
        )
        return (wrong or 0) >= self._policy.max_wrong_per_day


def _user_with_password(session: Session, email: str) -> User | None:
    return session.scalar(
        select(User)
        .join(PasswordCredential, PasswordCredential.user_id == User.id)
        .where(func.lower(User.email) == email, User.deleted_at.is_(None), User.disabled.is_(False))
    )


def _audit(session: Session, user: User, request: RequestInfo, details: str, **extra) -> None:
    record_audit(
        session, actor_user_id=user.id, request_id=request.request_id, ip=request.ip, scope="platform",
        action="Update", target_type="User", target_id=user.id, resource=user.email, details=details, **extra,
    )
