"""Findings, Strict 9-Status Governance, Comments, Occurrences & Safe Retests Routes."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.domain.finding_workflow import validate_git_link, validate_status_transition
from app.models.audit_log import AuditLog
from app.models.finding import Finding, FindingComment, FindingStatusHistory
from app.models.membership import Membership
from app.models.occurrence import Occurrence
from app.models.scan_run import ScanRun
from app.models.target import Target
from app.schemas.scan import (
    FindingCommentCreate,
    FindingListResponse,
    FindingPatchRequest,
    FindingResponse,
)
from app.services.scope_snapshot import ScopeSnapshotService

router = APIRouter()


@router.get("", response_model=FindingListResponse)
async def list_findings(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    project_id: Optional[UUID] = Query(default=None),
    scan_id: Optional[UUID] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    finding_status: Optional[str] = Query(default=None, alias="status"),
    verification: Optional[str] = Query(default=None),
    evidence_source: Optional[str] = Query(default=None),
    limit: int = Query(default=50, le=100),
):
    query = select(Finding).where(Finding.workspace_id == membership.workspace_id)
    if project_id:
        query = query.where(Finding.project_id == project_id)
    if scan_id:
        query = query.join(Occurrence, Occurrence.finding_id == Finding.id).where(
            Occurrence.scan_run_id == scan_id,
            Occurrence.workspace_id == membership.workspace_id,
        )
    if severity:
        query = query.where(Finding.severity == severity)
    if category:
        query = query.where(Finding.category == category)
    if finding_status:
        query = query.where(Finding.status == finding_status)
    if verification:
        query = query.where(Finding.verification == verification)
    if evidence_source:
        query = query.where(Finding.evidence_source == evidence_source)

    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    result = await db.execute(query.order_by(Finding.last_seen_at.desc()).limit(limit))
    return FindingListResponse(items=list(result.scalars().all()), next_cursor=None, total=int(total or 0))


@router.get("/{finding_id}", response_model=FindingResponse)
async def get_finding(
    finding_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")
    return finding


@router.patch("/{finding_id}", response_model=FindingResponse)
async def patch_finding(
    finding_id: UUID,
    payload: FindingPatchRequest,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")

    if payload.expected_version is not None and finding.version != payload.expected_version:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Finding was modified concurrently")

    old_status = finding.status
    old_severity = finding.severity
    now = datetime.now(timezone.utc)

    if payload.status is not None:
        new_st = payload.status.value
        # Never allow direct PATCH to treat `not_reproducible` alone as verified!
        try:
            validate_status_transition(
                old_status=old_status,
                new_status=new_st,
                actor_role=membership.role,
                rationale=payload.rationale,
                manual_resolution_approved=payload.manual_resolution_approved,
                retest_verified=False,
                accepted_risk_expires_at=payload.accepted_risk_expires_at or finding.accepted_risk_expires_at,
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

        if new_st == "false_positive":
            finding.false_positive_reason = payload.rationale
        elif new_st == "accepted_risk":
            finding.accepted_risk_expires_at = payload.accepted_risk_expires_at
            finding.accepted_risk_rationale = payload.rationale
        elif new_st == "resolved":
            finding.resolved_at = now
            finding.resolved_by = membership.user_id
        finding.status = new_st

    if payload.severity is not None:
        if membership.role not in ("owner", "admin", "analyst"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Severity override requires analyst/admin/owner role",
            )
        if not (payload.rationale or "").strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Severity override requires rationale")
        # original_severity is NEVER overwritten
        finding.severity = payload.severity.value
        finding.severity_override_reason = payload.rationale

    if payload.assignee_user_id is not None:
        member = (
            await db.execute(
                select(Membership).where(
                    Membership.workspace_id == membership.workspace_id,
                    Membership.user_id == payload.assignee_user_id,
                )
            )
        ).scalar_one_or_none()
        if not member:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assignee is not a workspace member")
        finding.assignee_user_id = payload.assignee_user_id

    if payload.due_at is not None:
        finding.due_at = payload.due_at

    if payload.git_link is not None:
        try:
            finding.git_link = validate_git_link(payload.git_link)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    finding.version = (finding.version or 1) + 1

    if payload.status is not None or payload.severity is not None:
        db.add(
            FindingStatusHistory(
                id=uuid.uuid4(),
                workspace_id=membership.workspace_id,
                finding_id=finding.id,
                old_status=old_status,
                new_status=finding.status,
                old_severity=old_severity if payload.severity else None,
                new_severity=finding.severity if payload.severity else None,
                changed_by=membership.user_id,
                rationale=payload.rationale,
            )
        )
        db.add(
            AuditLog(
                id=uuid.uuid4(),
                workspace_id=membership.workspace_id,
                actor_id=membership.user_id,
                action="finding.status_changed",
                resource_type="finding",
                resource_id=finding.id,
                audit_metadata={"old_status": old_status, "new_status": finding.status},
            )
        )

    await db.commit()
    await db.refresh(finding)
    return finding


@router.post("/{finding_id}/comments", status_code=status.HTTP_201_CREATED)
async def add_finding_comment(
    finding_id: UUID,
    payload: FindingCommentCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")

    comment = FindingComment(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        finding_id=finding_id,
        user_id=membership.user_id,
        comment=payload.comment,
        parent_comment_id=payload.parent_comment_id,
    )
    db.add(comment)
    await db.commit()
    return {"id": str(comment.id), "comment": comment.comment, "created_at": comment.created_at.isoformat()}


@router.get("/{finding_id}/comments")
async def list_finding_comments(
    finding_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    res = await db.execute(
        select(FindingComment)
        .where(FindingComment.finding_id == finding_id, FindingComment.workspace_id == membership.workspace_id)
        .order_by(FindingComment.created_at.asc())
    )
    return [
        {"id": str(c.id), "user_id": str(c.user_id), "comment": c.comment, "created_at": c.created_at.isoformat()}
        for c in res.scalars().all()
    ]


@router.get("/{finding_id}/history")
async def get_finding_history(
    finding_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    res = await db.execute(
        select(FindingStatusHistory)
        .where(FindingStatusHistory.finding_id == finding_id, FindingStatusHistory.workspace_id == membership.workspace_id)
        .order_by(FindingStatusHistory.changed_at.desc())
    )
    return [
        {
            "id": str(h.id),
            "old_status": h.old_status,
            "new_status": h.new_status,
            "old_severity": h.old_severity,
            "new_severity": h.new_severity,
            "changed_by": str(h.changed_by),
            "rationale": h.rationale,
            "changed_at": h.changed_at.isoformat(),
        }
        for h in res.scalars().all()
    ]


@router.get("/{finding_id}/occurrences")
async def get_finding_occurrences(
    finding_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    res = await db.execute(
        select(Occurrence)
        .where(Occurrence.finding_id == finding_id, Occurrence.workspace_id == membership.workspace_id)
        .order_by(Occurrence.snapshot_at.desc())
    )
    return [
        {
            "id": str(o.id),
            "scan_run_id": str(o.scan_run_id),
            "target_url": o.target_url,
            "location": o.location,
            "evidence_ref": o.evidence_ref,
            "evidence_summary": o.evidence_summary,
            "evidence_source": o.evidence_source,
            "engine_version": o.engine_version,
            "verification": o.verification,
            "snapshot_at": o.snapshot_at.isoformat(),
        }
        for o in res.scalars().all()
    ]


@router.post("/{finding_id}/retests", status_code=status.HTTP_202_ACCEPTED)
async def request_finding_retest(
    finding_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    """Schedule a compatible verification retest run pinned to the finding's ACTUAL target."""
    finding = (
        await db.execute(
            select(Finding).where(Finding.id == finding_id, Finding.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")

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

    target = None
    if prior_run:
        target = (
            await db.execute(
                select(Target).where(Target.id == prior_run.target_id, Target.workspace_id == membership.workspace_id)
            )
        ).scalar_one_or_none()
    if not target:
        occ = (
            await db.execute(
                select(Occurrence)
                .where(Occurrence.finding_id == finding.id, Occurrence.workspace_id == membership.workspace_id)
                .order_by(Occurrence.snapshot_at.desc())
            )
        ).scalars().first()
        if occ:
            occ_run = (await db.execute(select(ScanRun).where(ScanRun.id == occ.scan_run_id))).scalar_one_or_none()
            if occ_run:
                target = (
                    await db.execute(
                        select(Target).where(Target.id == occ_run.target_id, Target.workspace_id == membership.workspace_id)
                    )
                ).scalar_one_or_none()

    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Original target not found for finding retest")

    retest_run = ScanRun(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=finding.project_id,
        target_id=target.id,
        requested_by=membership.user_id,
        mode=prior_run.mode if prior_run else "public",
        state="queued",
        profile_snapshot={
            "retest_finding_id": str(finding.id),
            "prior_scan_run_id": str(prior_run.id) if prior_run else None,
            "engines": [finding.engine],
        },
        authorization_record={"authorized": True, "retest": True, "actor_id": str(membership.user_id)},
    )
    db.add(retest_run)
    await db.flush()
    await ScopeSnapshotService.create_snapshot(db, retest_run.id)

    old_status = finding.status
    finding.status = "fixed_pending_verification"
    finding.version = (finding.version or 1) + 1
    db.add(
        FindingStatusHistory(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            finding_id=finding.id,
            old_status=old_status,
            new_status="fixed_pending_verification",
            changed_by=membership.user_id,
            rationale=f"Retest scheduled (scan_run_id={retest_run.id})",
        )
    )
    await db.commit()

    from app.services.dispatch import dispatch_scan_pipeline
    dispatch_scan_pipeline(str(retest_run.id))

    return {
        "retest_scan_id": str(retest_run.id),
        "finding_id": str(finding.id),
        "target_id": str(target.id),
        "status": "queued",
        "finding_status": finding.status,
    }
