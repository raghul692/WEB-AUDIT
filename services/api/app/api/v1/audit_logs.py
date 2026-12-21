"""Read-Only Immutable Audit Logs Routes (client-side forgery POST removed)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.models.audit_log import AuditLog

router = APIRouter()


@router.get("")
async def list_audit_logs(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    action: Optional[str] = Query(default=None),
    limit: int = Query(default=50, le=200),
):
    """Return immutable workspace audit trail (server-written only)."""
    query = select(AuditLog).where(AuditLog.workspace_id == membership.workspace_id)
    if action:
        query = query.where(AuditLog.action == action)

    result = await db.execute(query.order_by(AuditLog.created_at.desc()).limit(limit))
    return [
        {
            "id": str(item.id),
            "workspace_id": str(item.workspace_id),
            "actor_id": str(item.actor_id) if item.actor_id else None,
            "action": item.action,
            "resource_type": item.resource_type,
            "resource_id": str(item.resource_id) if item.resource_id else None,
            "metadata": item.audit_metadata,
            "created_at": item.created_at.isoformat(),
        }
        for item in result.scalars().all()
    ]
