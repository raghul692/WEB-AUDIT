"""Transaction-local PostgreSQL Row-Level Security (RLS) helpers.

Automatically re-applies `app.current_user_id` and `app.current_workspace_id`
via `set_config(..., is_local=true)` at the start of every new transaction on
the session (so post-commit queries/refreshes never silently drop RLS context
and pooled connections never leak context across requests).
"""

from __future__ import annotations

from typing import Optional
from uuid import UUID

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session


def _apply_sync_rls_context(connection, user_id: str | None, workspace_id: str | None) -> None:
    if connection.dialect.name != "postgresql":
        return
    if user_id:
        connection.execute(
            text("SELECT set_config('app.current_user_id', :user_id, true)"),
            {"user_id": user_id},
        )
    if workspace_id:
        connection.execute(
            text("SELECT set_config('app.current_workspace_id', :workspace_id, true)"),
            {"workspace_id": workspace_id},
        )


def install_rls_listener(session: AsyncSession) -> None:
    """Attach an idempotent after_begin listener to re-bind RLS after commit/rollback."""
    sync_session: Session = session.sync_session
    if sync_session.info.get("_rls_listener_installed"):
        return

    @event.listens_for(sync_session, "after_begin")
    def _on_after_begin(sess: Session, _transaction, connection) -> None:
        user_id = sess.info.get("rls_user_id")
        workspace_id = sess.info.get("rls_workspace_id")
        if user_id or workspace_id:
            _apply_sync_rls_context(connection, user_id, workspace_id)

    sync_session.info["_rls_listener_installed"] = True


async def set_rls_context(
    session: AsyncSession,
    user_id: Optional[UUID] = None,
    workspace_id: Optional[UUID] = None,
) -> None:
    """Set transaction-local PostgreSQL GUCs and persist them for post-commit re-binding."""
    install_rls_listener(session)
    if user_id is not None:
        session.sync_session.info["rls_user_id"] = str(user_id)
    if workspace_id is not None:
        session.sync_session.info["rls_workspace_id"] = str(workspace_id)

    dialect_name = session.bind.dialect.name if session.bind is not None else "postgresql"
    if dialect_name != "postgresql":
        return

    if user_id is not None:
        await session.execute(
            text("SELECT set_config('app.current_user_id', :user_id, true)"),
            {"user_id": str(user_id)},
        )
    if workspace_id is not None:
        await session.execute(
            text("SELECT set_config('app.current_workspace_id', :workspace_id, true)"),
            {"workspace_id": str(workspace_id)},
        )


async def clear_rls_context(session: AsyncSession) -> None:
    """Clear stored and transaction-local RLS context variables."""
    session.sync_session.info.pop("rls_user_id", None)
    session.sync_session.info.pop("rls_workspace_id", None)
    dialect_name = session.bind.dialect.name if session.bind is not None else "postgresql"
    if dialect_name != "postgresql":
        return

    if session.in_transaction():
        await session.execute(text("SELECT set_config('app.current_user_id', '', true)"))
        await session.execute(text("SELECT set_config('app.current_workspace_id', '', true)"))
