"""Platform Ops Endpoints (strictly platform-admin gated)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_db, require_platform_admin
from app.models.ops import (
    AbuseReport,
    CircuitBreaker,
    DlqEntry,
    DomainBlocklist,
    FormulaVersionRegistry,
    RulePackRegistry,
)
from app.models.scan_run import ScanRun
from app.models.workspace import Workspace

router = APIRouter()


class CircuitBreakerUpsert(BaseModel):
    scope_type: str = Field(pattern="^(global|tenant|domain|pool|engine)$")
    scope_key: str = Field(default="*", min_length=1, max_length=255)
    state: str = Field(pattern="^(closed|open)$")
    reason: Optional[str] = Field(default=None, max_length=500)


class BlocklistCreate(BaseModel):
    domain_pattern: str = Field(min_length=3, max_length=255)
    reason: str = Field(min_length=3, max_length=500)


@router.get("/workers")
async def get_worker_fleet(
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    queued_pub = (
        await db.execute(select(func.count(ScanRun.id)).where(ScanRun.state == "queued", ScanRun.mode == "public"))
    ).scalar() or 0
    queued_deep = (
        await db.execute(select(func.count(ScanRun.id)).where(ScanRun.state == "queued", ScanRun.mode == "deep"))
    ).scalar() or 0
    running = (
        await db.execute(select(func.count(ScanRun.id)).where(ScanRun.state.in_(["validating", "discovering", "scanning", "normalizing", "reporting"])))
    ).scalar() or 0
    return {
        "pools": [
            {"name": "engines_public", "queue_depth": int(queued_pub), "status": "configured"},
            {"name": "engines_deep", "queue_depth": int(queued_deep), "status": "feature_flagged"},
        ],
        "active_scans": int(running),
    }


@router.get("/circuit-breakers")
async def list_circuit_breakers(
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    rows = (await db.execute(select(CircuitBreaker))).scalars().all()
    return [
        {
            "id": str(c.id),
            "scope_type": c.scope_type,
            "scope_key": c.scope_key,
            "state": c.state,
            "reason": c.reason,
            "updated_at": c.updated_at.isoformat(),
        }
        for c in rows
    ]


@router.post("/circuit-breakers", status_code=status.HTTP_201_CREATED)
async def upsert_circuit_breaker(
    payload: CircuitBreakerUpsert,
    db: AsyncSession = Depends(get_db),
    admin: ActiveMembership = Depends(require_platform_admin),
):
    row = (
        await db.execute(
            select(CircuitBreaker).where(
                CircuitBreaker.scope_type == payload.scope_type,
                CircuitBreaker.scope_key == payload.scope_key.lower(),
            )
        )
    ).scalar_one_or_none()
    if row:
        row.state = payload.state
        row.reason = payload.reason
        row.updated_by = admin.user_id
    else:
        row = CircuitBreaker(
            id=uuid.uuid4(),
            scope_type=payload.scope_type,
            scope_key=payload.scope_key.lower(),
            state=payload.state,
            reason=payload.reason,
            updated_by=admin.user_id,
        )
        db.add(row)
    await db.commit()
    return {"id": str(row.id), "scope_type": row.scope_type, "scope_key": row.scope_key, "state": row.state}


@router.get("/dlq")
async def list_dlq(
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    rows = (await db.execute(select(DlqEntry).order_by(DlqEntry.created_at.desc()).limit(100))).scalars().all()
    return [
        {
            "id": str(d.id),
            "queue_name": d.queue_name,
            "task_name": d.task_name,
            "error": d.error,
            "attempts": d.attempts,
            "replayed_at": d.replayed_at.isoformat() if d.replayed_at else None,
            "created_at": d.created_at.isoformat(),
        }
        for d in rows
    ]


@router.post("/dlq/{entry_id}/replay")
async def replay_dlq_entry(
    entry_id: UUID,
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    entry = (await db.execute(select(DlqEntry).where(DlqEntry.id == entry_id))).scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DLQ entry not found")
    entry.replayed_at = datetime.now(timezone.utc)
    await db.commit()
    return {"id": str(entry.id), "replayed": True}


@router.get("/abuse-reports")
async def list_abuse_reports(
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    rows = (await db.execute(select(AbuseReport).order_by(AbuseReport.created_at.desc()).limit(100))).scalars().all()
    return [{"id": str(a.id), "domain": a.domain, "reason": a.reason, "status": a.status} for a in rows]


@router.post("/blocklist", status_code=status.HTTP_201_CREATED)
async def add_blocklist_domain(
    payload: BlocklistCreate,
    db: AsyncSession = Depends(get_db),
    admin: ActiveMembership = Depends(require_platform_admin),
):
    entry = DomainBlocklist(
        id=uuid.uuid4(),
        domain_pattern=payload.domain_pattern.strip().lower(),
        reason=payload.reason,
        created_by=admin.user_id,
    )
    db.add(entry)
    await db.commit()
    return {"id": str(entry.id), "domain_pattern": entry.domain_pattern}


@router.post("/workspaces/{workspace_id}/suspend")
async def suspend_workspace(
    workspace_id: UUID,
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    ws = (await db.execute(select(Workspace).where(Workspace.id == workspace_id))).scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    ws.status = "suspended"
    await db.commit()
    return {"id": str(ws.id), "status": "suspended"}


@router.get("/rule-packs")
async def list_rule_packs(
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    rows = (await db.execute(select(RulePackRegistry))).scalars().all()
    return [{"id": str(r.id), "engine": r.engine, "version": r.version, "digest": r.digest, "is_active": r.is_active} for r in rows]


@router.get("/formula-versions")
async def list_formula_versions(
    db: AsyncSession = Depends(get_db),
    _admin: ActiveMembership = Depends(require_platform_admin),
):
    rows = (await db.execute(select(FormulaVersionRegistry))).scalars().all()
    return [{"id": str(f.id), "version": f.version, "weights": f.weights, "is_default": f.is_default} for f in rows]
