"""Transaction-local PostgreSQL Row-Level Security (RLS) helpers.

Automatically re-applies `app.current_user_id` and `app.current_workspace_id`
via `set_config(..., is_local=true)` at the start of every new transaction on
the session (so post-commit queries/refreshes never silently drop RLS context
and pooled connections never leak context across requests).
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional
from uuid import UUID

from sqlalchemy import event, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session


def _is_postgres(session: AsyncSession) -> bool:
    return session.bind is not None and session.bind.dialect.name == "postgresql"


async def workspace_slug_exists(session: AsyncSession, slug: str) -> bool:
    """Check global slug uniqueness across tenants (uses SECURITY DEFINER RPC on PostgreSQL)."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT public.rls_workspace_slug_exists(:slug)"),
            {"slug": slug},
        )
        return bool(res.scalar())
    from app.models.workspace import Workspace

    return (await session.execute(select(Workspace.id).where(Workspace.slug == slug))).scalar_one_or_none() is not None


async def resolve_api_key_workspace(session: AsyncSession, key_hash: str) -> Optional[UUID]:
    """Resolve workspace_id for an unrevoked API key hash before binding RLS."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT public.rls_resolve_api_key_workspace(:key_hash)"),
            {"key_hash": key_hash},
        )
        val = res.scalar_one_or_none()
        return UUID(str(val)) if val else None
    from app.models.membership import WorkspaceApiKey

    row = (
        await session.execute(
            select(WorkspaceApiKey.workspace_id).where(
                WorkspaceApiKey.hashed_secret == key_hash,
                WorkspaceApiKey.revoked_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    return row


async def resolve_invitation_workspace(session: AsyncSession, token_hash: str) -> Optional[UUID]:
    """Resolve workspace_id for an invitation token hash before binding RLS."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT public.rls_resolve_invitation_workspace(:token_hash)"),
            {"token_hash": token_hash},
        )
        val = res.scalar_one_or_none()
        return UUID(str(val)) if val else None
    from app.models.membership import WorkspaceInvitation

    return (
        await session.execute(
            select(WorkspaceInvitation.workspace_id).where(WorkspaceInvitation.token_hash == token_hash)
        )
    ).scalar_one_or_none()


async def resolve_share_link_workspace(session: AsyncSession, token_hash: str) -> Optional[UUID]:
    """Resolve workspace_id for a guest report share link token hash before binding RLS."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT public.rls_resolve_share_link_workspace(:token_hash)"),
            {"token_hash": token_hash},
        )
        val = res.scalar_one_or_none()
        return UUID(str(val)) if val else None
    from app.models.report import ReportShareLink

    return (
        await session.execute(
            select(ReportShareLink.workspace_id).where(ReportShareLink.token_hash == token_hash)
        )
    ).scalar_one_or_none()


async def resolve_scan_run_workspace(session: AsyncSession, scan_run_id: UUID) -> Optional[UUID]:
    """Resolve workspace_id for a ScanRun before binding worker RLS."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT public.rls_resolve_scan_run_workspace(:scan_run_id)"),
            {"scan_run_id": str(scan_run_id)},
        )
        val = res.scalar_one_or_none()
        return UUID(str(val)) if val else None
    from app.models.scan_run import ScanRun

    return (
        await session.execute(select(ScanRun.workspace_id).where(ScanRun.id == scan_run_id))
    ).scalar_one_or_none()


async def list_stale_scan_run_refs(session: AsyncSession, ref: datetime) -> list[tuple[UUID, UUID]]:
    """Return (scan_run_id, workspace_id) pairs for expired active scan leases."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT id, workspace_id FROM public.rls_list_stale_scan_runs(:ref)"),
            {"ref": ref},
        )
        return [(UUID(str(r[0])), UUID(str(r[1]))) for r in res.all()]
    from app.models.scan_run import ScanRun

    res = await session.execute(
        select(ScanRun.id, ScanRun.workspace_id).where(
            ScanRun.state.in_(["validating", "discovering", "scanning", "normalizing", "reporting"]),
            ScanRun.lease_expires_at.is_not(None),
            ScanRun.lease_expires_at < ref,
        )
    )
    return [(r[0], r[1]) for r in res.all()]


async def list_expired_accepted_risk_refs(session: AsyncSession, now: datetime) -> list[tuple[UUID, UUID]]:
    """Return (finding_id, workspace_id) pairs for expired accepted_risk findings."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT id, workspace_id FROM public.rls_list_expired_accepted_risks(:now)"),
            {"now": now},
        )
        return [(UUID(str(r[0])), UUID(str(r[1]))) for r in res.all()]
    from app.models.finding import Finding

    res = await session.execute(
        select(Finding.id, Finding.workspace_id).where(
            Finding.status == "accepted_risk",
            Finding.accepted_risk_expires_at.is_not(None),
            Finding.accepted_risk_expires_at < now,
        )
    )
    return [(r[0], r[1]) for r in res.all()]


async def list_due_schedule_refs(session: AsyncSession, now: datetime) -> list[tuple[UUID, UUID]]:
    """Return (schedule_id, workspace_id) pairs for enabled schedules ready to evaluate."""
    if _is_postgres(session):
        res = await session.execute(
            text("SELECT id, workspace_id FROM public.rls_list_due_scan_schedules(:now)"),
            {"now": now},
        )
        return [(UUID(str(r[0])), UUID(str(r[1]))) for r in res.all()]
    from app.models.ops import ScanSchedule

    res = await session.execute(
        select(ScanSchedule.id, ScanSchedule.workspace_id).where(ScanSchedule.enabled.is_(True))
    )
    return [(r[0], r[1]) for r in res.all()]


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
