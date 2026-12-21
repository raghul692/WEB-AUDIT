"""Server-side scan quotas and queue backpressure helpers."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

ACTIVE_STATES = ("queued", "validating", "discovering", "scanning", "normalizing", "reporting")


async def check_scan_admission_quota(
    db: AsyncSession,
    workspace_id: UUID,
    max_active_per_workspace: int = 5,
    max_global_queue_depth: int = 200,
) -> tuple[bool, str | None, int]:
    """Return (allowed, reason, retry_after_seconds)."""
    from app.models.scan_run import ScanRun

    ws_active = (
        await db.execute(
            select(func.count(ScanRun.id)).where(
                ScanRun.workspace_id == workspace_id,
                ScanRun.state.in_(ACTIVE_STATES),
            )
        )
    ).scalar() or 0
    if ws_active >= max_active_per_workspace:
        return False, f"Workspace active scan quota reached ({max_active_per_workspace})", 30

    global_queued = (
        await db.execute(
            select(func.count(ScanRun.id)).where(ScanRun.state == "queued")
        )
    ).scalar() or 0
    if global_queued >= max_global_queue_depth:
        return False, "Platform scan queue is at capacity; retry shortly", 60

    return True, None, 0
