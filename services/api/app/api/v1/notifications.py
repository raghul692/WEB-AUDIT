"""Notifications Inbox & Read-Receipt Routes."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.models.governance import Notification

router = APIRouter()


@router.get("")
async def list_notifications(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, le=100),
):
    query = select(Notification).where(
        Notification.workspace_id == membership.workspace_id,
        or_(Notification.user_id.is_(None), Notification.user_id == membership.user_id),
    )
    if unread_only:
        query = query.where(Notification.read_at.is_(None))
    res = await db.execute(query.order_by(Notification.created_at.desc()).limit(limit))
    return [
        {
            "id": str(n.id),
            "channel": n.channel,
            "event_type": n.event_type,
            "title": n.title,
            "body": n.body,
            "delivery_status": n.delivery_status,
            "read_at": n.read_at.isoformat() if n.read_at else None,
            "created_at": n.created_at.isoformat(),
        }
        for n in res.scalars().all()
    ]


@router.post("/read-all")
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    rows = (
        await db.execute(
            select(Notification).where(
                Notification.workspace_id == membership.workspace_id,
                or_(Notification.user_id.is_(None), Notification.user_id == membership.user_id),
                Notification.read_at.is_(None),
            )
        )
    ).scalars().all()
    now = datetime.now(timezone.utc)
    for row in rows:
        row.read_at = now
    await db.commit()
    return {"marked_read": len(rows)}


@router.post("/{notification_id}/read")
async def mark_notification_read(
    notification_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    row = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    row.read_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": str(row.id), "read_at": row.read_at.isoformat()}
