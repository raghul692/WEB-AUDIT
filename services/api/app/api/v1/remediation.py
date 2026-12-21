"""AI Advisory Remediation, Dismiss-with-Rationale & Compatible Retest Comparison."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.audit_log import AuditLog
from app.models.engine_job import EngineJob
from app.models.finding import Finding, FindingStatusHistory
from app.models.occurrence import Occurrence
from app.models.scan_run import ScanRun
from app.services.ai_advisory import generate_remediation_advisory

router = APIRouter()


class AnalyzeRequest(BaseModel):
    finding_id: UUID


class DismissAdvisoryRequest(BaseModel):
    rationale: str = Field(min_length=5, max_length=1000)


class RetestCompareRequest(BaseModel):
    finding_id: UUID
    retest_scan_id: UUID


@router.post("/analyze")
async def analyze_finding_remediation(
    payload: AnalyzeRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    """Produce prompt-injection-safe advisory remediation guidance for a finding."""
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == payload.finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")

    latest_occ = (
        await db.execute(
            select(Occurrence)
            .where(Occurrence.finding_id == finding.id, Occurrence.workspace_id == membership.workspace_id)
            .order_by(Occurrence.snapshot_at.desc())
        )
    ).scalars().first()
    advisory = await generate_remediation_advisory(
        {
            "rule_id": finding.rule_id,
            "category": finding.category,
            "severity": finding.severity,
            "confidence": finding.confidence,
            "title": finding.title,
            "description": finding.description,
            "recommendation": finding.recommendation,
            "affected_asset": finding.affected_asset,
        },
        latest_occ.evidence_summary if latest_occ else {},
    )
    finding.ai_advisory = advisory.model_dump()
    await db.commit()
    return advisory.model_dump()


@router.post("/{finding_id}/dismiss")
async def dismiss_ai_advisory(
    finding_id: UUID,
    payload: DismissAdvisoryRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    """Dismiss advisory guidance with auditable rationale (preserves deterministic finding)."""
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")

    advisory = dict(finding.ai_advisory or {})
    advisory["dismissed"] = True
    advisory["dismissed_reason"] = payload.rationale.strip()
    advisory["dismissed_by"] = str(membership.user_id)
    advisory["dismissed_at"] = datetime.now(timezone.utc).isoformat()
    finding.ai_advisory = advisory
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="ai_advisory.dismissed",
            resource_type="finding",
            resource_id=finding.id,
            audit_metadata={"rationale": payload.rationale.strip()},
        )
    )
    await db.commit()
    return {"dismissed": True, "finding_id": str(finding.id)}


@router.post("/retest-compare")
async def compare_finding_retest(
    payload: RetestCompareRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    """Compare original finding against a compatible completed retest scan run."""
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == payload.finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")

    retest_scan = (
        await db.execute(
            select(ScanRun).where(ScanRun.id == payload.retest_scan_id, ScanRun.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not retest_scan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Retest scan run not found")

    prior_run = None
    if finding.latest_scan_run_id:
        prior_run = (
            await db.execute(
                select(ScanRun).where(
                    ScanRun.id == finding.latest_scan_run_id,
                    ScanRun.workspace_id == membership.workspace_id,
                )
            )
        ).scalar_one_or_none()

    compatible = True
    compatibility_reason = None
    if prior_run:
        if prior_run.target_id != retest_scan.target_id or prior_run.mode != retest_scan.mode:
            compatible = False
            compatibility_reason = "Retest target or mode does not match original run."
        elif prior_run.scope_hash and retest_scan.scope_hash and prior_run.scope_hash != retest_scan.scope_hash:
            compatible = False
            compatibility_reason = "Retest scope hash differs from original run."

    # Check that the finding's owning engine ACTUALLY completed in the retest
    engine_job = (
        await db.execute(
            select(EngineJob).where(
                EngineJob.scan_run_id == retest_scan.id,
                EngineJob.engine == finding.engine,
                EngineJob.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    engine_completed = bool(engine_job and engine_job.state == "completed")

    reobserved = (
        await db.execute(
            select(Occurrence).where(
                Occurrence.finding_id == finding.id,
                Occurrence.scan_run_id == retest_scan.id,
                Occurrence.workspace_id == membership.workspace_id,
            )
        )
    ).scalars().first() is not None

    verified_resolved = False
    if retest_scan.state in ("completed", "completed_with_warnings") and compatible and engine_completed and not reobserved:
        old_status = finding.status
        finding.verification = "not_reproducible"
        finding.status = "resolved"
        finding.resolved_at = datetime.now(timezone.utc)
        finding.resolved_by = membership.user_id
        finding.version = (finding.version or 1) + 1
        verified_resolved = True
        db.add(
            FindingStatusHistory(
                id=uuid.uuid4(),
                workspace_id=membership.workspace_id,
                finding_id=finding.id,
                old_status=old_status,
                new_status="resolved",
                changed_by=membership.user_id,
                rationale=f"Retest passed (compatible run {retest_scan.id}, engine '{finding.engine}' completed without re-observing finding)",
            )
        )
        db.add(
            AuditLog(
                id=uuid.uuid4(),
                workspace_id=membership.workspace_id,
                actor_id=membership.user_id,
                action="finding.retest_verified_resolved",
                resource_type="finding",
                resource_id=finding.id,
                audit_metadata={"retest_scan_id": str(retest_scan.id)},
            )
        )
        await db.commit()

    return {
        "finding_id": str(finding.id),
        "retest_scan_id": str(retest_scan.id),
        "retest_scan_state": retest_scan.state,
        "compatible": compatible,
        "compatibility_reason": compatibility_reason,
        "engine_completed": engine_completed,
        "reobserved": reobserved,
        "retest_verified": verified_resolved,
        "verification": finding.verification,
        "status": finding.status,
    }
