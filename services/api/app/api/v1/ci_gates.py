"""CI/CD Release Gate Policies & Deterministic Evaluation Endpoint."""

from __future__ import annotations

import uuid
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.finding import Finding
from app.models.occurrence import Occurrence
from app.models.ops import CiGatePolicy
from app.models.scan_run import ScanRun

router = APIRouter()


class CiGateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    project_id: Optional[UUID] = None
    max_critical: int = Field(default=0, ge=0)
    max_high: int = Field(default=0, ge=0)
    min_coverage_pct: int = Field(default=80, ge=0, le=100)
    block_on_incomplete: bool = True


class CiGateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    max_critical: Optional[int] = Field(default=None, ge=0)
    max_high: Optional[int] = Field(default=None, ge=0)
    min_coverage_pct: Optional[int] = Field(default=None, ge=0, le=100)
    block_on_incomplete: Optional[bool] = None


class CiGateEvaluateRequest(BaseModel):
    policy_id: UUID
    scan_run_id: UUID


@router.get("")
async def list_ci_gates(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    rows = (
        await db.execute(select(CiGatePolicy).where(CiGatePolicy.workspace_id == membership.workspace_id))
    ).scalars().all()
    return [
        {
            "id": str(p.id),
            "name": p.name,
            "project_id": str(p.project_id) if p.project_id else None,
            "max_critical": p.max_critical,
            "max_high": p.max_high,
            "min_coverage_pct": p.min_coverage_pct,
            "block_on_incomplete": p.block_on_incomplete,
        }
        for p in rows
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_ci_gate(
    payload: CiGateCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    policy = CiGatePolicy(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=payload.project_id,
        name=payload.name.strip(),
        max_critical=payload.max_critical,
        max_high=payload.max_high,
        min_coverage_pct=payload.min_coverage_pct,
        block_on_incomplete=payload.block_on_incomplete,
    )
    db.add(policy)
    await db.commit()
    return {
        "id": str(policy.id),
        "name": policy.name,
        "project_id": str(policy.project_id) if policy.project_id else None,
        "max_critical": policy.max_critical,
        "max_high": policy.max_high,
        "min_coverage_pct": policy.min_coverage_pct,
        "block_on_incomplete": policy.block_on_incomplete,
    }


@router.patch("/{policy_id}")
async def update_ci_gate(
    policy_id: UUID,
    payload: CiGateUpdate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    policy = (
        await db.execute(
            select(CiGatePolicy).where(
                CiGatePolicy.id == policy_id,
                CiGatePolicy.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="CI gate policy not found")
    if payload.name is not None:
        policy.name = payload.name.strip()
    if payload.max_critical is not None:
        policy.max_critical = payload.max_critical
    if payload.max_high is not None:
        policy.max_high = payload.max_high
    if payload.min_coverage_pct is not None:
        policy.min_coverage_pct = payload.min_coverage_pct
    if payload.block_on_incomplete is not None:
        policy.block_on_incomplete = payload.block_on_incomplete
    await db.commit()
    return {
        "id": str(policy.id),
        "name": policy.name,
        "project_id": str(policy.project_id) if policy.project_id else None,
        "max_critical": policy.max_critical,
        "max_high": policy.max_high,
        "min_coverage_pct": policy.min_coverage_pct,
        "block_on_incomplete": policy.block_on_incomplete,
    }


@router.delete("/{policy_id}")
async def delete_ci_gate(
    policy_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    policy = (
        await db.execute(
            select(CiGatePolicy).where(
                CiGatePolicy.id == policy_id,
                CiGatePolicy.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="CI gate policy not found")
    await db.delete(policy)
    await db.commit()
    return {"deleted": True, "id": str(policy_id)}


@router.post("/evaluate")
async def evaluate_ci_gate(
    payload: CiGateEvaluateRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    policy = (
        await db.execute(
            select(CiGatePolicy).where(
                CiGatePolicy.id == payload.policy_id,
                CiGatePolicy.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not policy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="CI gate policy not found")

    scan_run = (
        await db.execute(
            select(ScanRun).where(
                ScanRun.id == payload.scan_run_id,
                ScanRun.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")

    findings = (
        await db.execute(
            select(Finding)
            .join(Occurrence, Occurrence.finding_id == Finding.id)
            .where(
                Occurrence.scan_run_id == scan_run.id,
                Finding.workspace_id == membership.workspace_id,
                Finding.status.notin_(["resolved", "false_positive", "accepted_risk"]),
            )
        )
    ).scalars().all()

    critical_count = sum(1 for f in findings if f.severity == "critical")
    high_count = sum(1 for f in findings if f.severity == "high")
    cov = float(scan_run.coverage_pct) if scan_run.coverage_pct is not None else None
    reasons: list[str] = []

    if policy.block_on_incomplete and scan_run.state not in ("completed",):
        reasons.append(f"Scan did not finish cleanly (state={scan_run.state})")
    if critical_count > policy.max_critical:
        reasons.append(f"Critical findings {critical_count} > max {policy.max_critical}")
    if high_count > policy.max_high:
        reasons.append(f"High findings {high_count} > max {policy.max_high}")
    if cov is None or cov < policy.min_coverage_pct:
        reasons.append(f"Coverage {cov if cov is not None else 'not_applicable'} < required {policy.min_coverage_pct}%")

    return {
        "decision": "fail" if reasons else "pass",
        "reasons": reasons,
        "critical_count": critical_count,
        "high_count": high_count,
        "coverage_pct": cov,
        "scan_state": scan_run.state,
    }
