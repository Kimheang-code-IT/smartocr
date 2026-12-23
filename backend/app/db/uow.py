"""Unit of Work (B05 plan §3.4, slice B05-S2, PROVISIONAL).

A thin wrapper over B02's ``session_scope``, so the commit / rollback /
always-close behaviour tested in B02 is the only transaction behaviour:

* The **service** owns the unit of work, not the router and not a repository.
  Repositories receive ``uow.session`` and never commit (AC-B05-03).
* One unit of work per service call. **Nesting is refused**: opening a second
  unit of work while one is active in the same execution context raises
  ``UnitOfWorkError``, so a hidden inner commit cannot split one business
  operation into two transactions. The two documented sagas
  (``finalize_upload``, ``purge_items``) use two *sequential* units of work,
  never nested ones.
* An instance is **single-use**. The session is reachable only inside the
  ``with`` block, so nothing can keep using a closed session afterwards.

Nesting is detected with a ``ContextVar``, which is per thread and per asyncio
task, so concurrent requests do not see each other's units of work.

Status: provisional, AI-drafted under ``DEC-20``; student review and
Kimheang's review (``B-05``) pending.
"""

from __future__ import annotations

from collections.abc import Callable
from contextlib import AbstractContextManager
from contextvars import ContextVar, Token
from types import TracebackType

from sqlalchemy.orm import Session, sessionmaker

from app.db.session import session_scope

_active: ContextVar[bool] = ContextVar("smartocr_uow_active", default=False)


class UnitOfWorkError(RuntimeError):
    """The unit of work was misused (nested, reused, or used outside ``with``).

    A programming error, deliberately not a ``DomainError``.
    """


class UnitOfWork:
    """One database transaction for one service call.

    Usage::

        with uow_factory() as uow:
            repo = DocumentRepository(uow.session)
            ...
        # committed here; rolled back if the block raised
    """

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory
        self._scope: AbstractContextManager[Session] | None = None
        self._session: Session | None = None
        self._token: Token[bool] | None = None
        self._used = False

    @property
    def session(self) -> Session:
        """The open session. Only valid inside the ``with`` block."""
        if self._session is None:
            raise UnitOfWorkError("the session is only available inside 'with UnitOfWork'")
        return self._session

    def __enter__(self) -> UnitOfWork:
        if self._used:
            raise UnitOfWorkError("a UnitOfWork is single-use; create a new one")
        if _active.get():
            raise UnitOfWorkError("nested units of work are not allowed")
        self._used = True
        scope = session_scope(self._session_factory)
        session = scope.__enter__()  # opens the session; nothing can fail after this
        self._scope = scope
        self._session = session
        self._token = _active.set(True)
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        tb: TracebackType | None,
    ) -> bool | None:
        scope, token = self._scope, self._token
        self._session = None  # closed by session_scope either way
        self._scope = None
        self._token = None
        try:
            if scope is None:  # __exit__ without a successful __enter__
                raise UnitOfWorkError("UnitOfWork exited without being entered")
            # session_scope commits on a clean exit, so a failing COMMIT raises
            # from here. Otherwise it rolls back, closes and re-raises the
            # block's exception, which here means returning falsy.
            return scope.__exit__(exc_type, exc, tb)
        finally:
            if token is not None:
                _active.reset(token)


UnitOfWorkFactory = Callable[[], UnitOfWork]


def unit_of_work_factory(session_factory: sessionmaker[Session]) -> UnitOfWorkFactory:
    """Return a callable that makes a fresh ``UnitOfWork`` per service call."""

    def make() -> UnitOfWork:
        return UnitOfWork(session_factory)

    return make
