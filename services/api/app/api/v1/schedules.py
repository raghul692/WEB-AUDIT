"""Recurring Scan Schedules (croniter + blackout windows)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from croniter import croniter
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.ops import ScanSchedule
from app.models.target import Target

router = APIRouter()


class ScheduleCreate(BaseModel):
    target_id: UUID
    name: str = Field(min_length=1, max_length=120)
    cron_expression: str = Field(min_length=5, max_length=100)
    timezone: str = Field(default="UTC", max_length=64)
    mode: str = Field(default="public", pattern="^(public|deep)$")
    profile_name: str = Field(default="public-standard", max_length=100)
    blackout_windows: list[dict] = Field(default_factory=list)
    enabled: bool = True


class ScheduleUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    cron_expression: Optional[str] = Field(default=None, min_length=5, max_length=100)
    timezone: Optional[str] = Field(default=None, max_length=64)
    enabled: Optional[bool] = None


@router.get("")
async def list_schedules(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    rows = (
        await db.execute(select(ScanSchedule).where(ScanSchedule.workspace_id == membership.workspace_id))
    ).scalars().all()
    return [
        {
            "id": str(s.id),
            "target_id": str(s.target_id),
            "name": s.name,
            "cron_expression": s.cron_expression,
            "timezone": s.timezone,
            "mode": s.mode,
            "profile_name": s.profile_name,
            "blackout_windows": s.blackout_windows,
            "enabled": s.enabled,
            "next_run_at": s.next_run_at.isoformat() if s.next_run_at else None,
        }
        for s in rows
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_schedule(
    payload: ScheduleCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    if not croniter.is_valid(payload.cron_expression):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid cron expression")
    target = (
        await db.execute(
            select(Target).where(Target.id == payload.target_id, Target.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    nxt = croniter(payload.cron_expression, datetime.now(timezone.utc)).get_next(datetime)
    sch = ScanSchedule(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        target_id=target.id,
        name=payload.name.strip(),
        cron_expression=payload.cron_expression,
        timezone=payload.timezone,
        mode=payload.mode,
        profile_name=payload.profile_name,
        blackout_windows=payload.blackout_windows,
        enabled=payload.enabled,
        next_run_at=nxt,
    )
    db.add(sch)
    await db.commit()
    return {"id": str(sch.id), "next_run_at": nxt.isoformat(), "enabled": sch.enabled}


@router.patch("/{schedule_id}")
async def update_schedule(
    schedule_id: UUID,
    payload: ScheduleUpdate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    sch = (
        await db.execute(
            select(ScanSchedule).where(
                ScanSchedule.id == schedule_id,
                ScanSchedule.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    if payload.name is not None:
        sch.name = payload.name.strip()
    if payload.cron_expression is not None:
        if not croniter.is_valid(payload.cron_expression):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid cron expression")
        sch.cron_expression = payload.cron_expression
        sch.next_run_at = croniter(payload.cron_expression, datetime.now(timezone.utc)).get_next(datetime)
    if payload.timezone is not None:
        sch.timezone = payload.timezone
    if payload.enabled is not None:
        sch.enabled = payload.enabled
    await db.commit()
    return {
        "id": str(sch.id),
        "target_id": str(sch.target_id),
        "name": sch.name,
        "cron_expression": sch.cron_expression,
        "timezone": sch.timezone,
        "mode": sch.mode,
        "profile_name": sch.profile_name,
        "blackout_windows": sch.blackout_windows,
        "enabled": sch.enabled,
        "next_run_at": sch.next_run_at.isoformat() if sch.next_run_at else None,
    }


@router.delete("/{schedule_id}")
async def delete_schedule(
    schedule_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    sch = (
        await db.execute(
            select(ScanSchedule).where(
                ScanSchedule.id == schedule_id,
                ScanSchedule.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not sch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    await db.delete(sch)
    await db.commit()
    return {"deleted": True, "id": str(schedule_id)}
