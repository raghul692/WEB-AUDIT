"""Durable DB-backed lease, heartbeat, and stale-job recovery helpers."""

from __future__ import annotations

import socket
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional, cast
from uuid import UUID

from sqlalchemy import CursorResult, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession


def _worker_id() -> str:
    return f"{socket.gethostname()}:{uuid.uuid4().hex[:8]}"


async def acquire_scan_lease(
    db: AsyncSession,
    scan_run_id: UUID,
    lease_ttl_seconds: int = 180,
    owner: Optional[str] = None,
) -> Optional[str]:
    """Atomically acquire a lease if unleased or expired. Returns owner ID on success."""
    from app.models.scan_run import ScanRun

    now = datetime.now(timezone.utc)
    lease_owner = owner or _worker_id()
    expires_at = now + timedelta(seconds=lease_ttl_seconds)

    res = await db.execute(
        update(ScanRun)
        .where(
            ScanRun.id == scan_run_id,
            ScanRun.state.in_(["queued", "validating", "discovering", "scanning", "normalizing", "reporting"]),
            or_(ScanRun.lease_expires_at.is_(None), ScanRun.lease_expires_at < now),
        )
        .values(lease_owner=lease_owner, lease_expires_at=expires_at, heartbeat_at=now)
    )
    rowcount = cast(CursorResult[Any], res).rowcount
    if rowcount and rowcount > 0:
        await db.flush()
        return lease_owner
    return None


async def renew_scan_lease(
    db: AsyncSession,
    scan_run_id: UUID,
    owner: str,
    lease_ttl_seconds: int = 180,
) -> bool:
    """Extend lease expiry and update heartbeat timestamp for current owner."""
    from app.models.scan_run import ScanRun

    now = datetime.now(timezone.utc)
    res = await db.execute(
        update(ScanRun)
        .where(ScanRun.id == scan_run_id, ScanRun.lease_owner == owner)
        .values(heartbeat_at=now, lease_expires_at=now + timedelta(seconds=lease_ttl_seconds))
    )
    await db.flush()
    rowcount = cast(CursorResult[Any], res).rowcount
    return bool(rowcount and rowcount > 0)


async def release_scan_lease(db: AsyncSession, scan_run_id: UUID, owner: Optional[str] = None) -> None:
    """Release lease on completion, cancellation, or failure."""
    from app.models.scan_run import ScanRun

    stmt = update(ScanRun).where(ScanRun.id == scan_run_id)
    if owner:
        stmt = stmt.where(ScanRun.lease_owner == owner)
    await db.execute(stmt.values(lease_owner=None, lease_expires_at=None))
    await db.flush()


async def find_stale_scan_runs(db: AsyncSession, now: Optional[datetime] = None) -> list:
    """Return active ScanRuns whose lease has expired."""
    from app.models.scan_run import ScanRun

    ref = now or datetime.now(timezone.utc)
    res = await db.execute(
        select(ScanRun).where(
            ScanRun.state.in_(["validating", "discovering", "scanning", "normalizing", "reporting"]),
            ScanRun.lease_expires_at.is_not(None),
            ScanRun.lease_expires_at < ref,
        )
    )
    return list(res.scalars().all())
