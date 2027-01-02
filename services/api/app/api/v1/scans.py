"""Scans Lifecycle, Assets, Coverage, Engines, Events, Cancel, Compare & Immutable Reports."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.audit_log import AuditLog
from app.models.engine_job import EngineJob
from app.models.finding import Finding
from app.models.governance import ReportBrandProfile, ReportSnapshot
from app.models.occurrence import Occurrence
from app.models.project import Project
from app.models.report import Report
from app.models.scan_run import ScanAsset, ScanEvent, ScanRun
from app.models.target import Target
from app.models.workspace import Workspace
from app.schemas.scan import (
    EngineJobResponse,
    QuickStartScanRequest,
    QuickStartScanResponse,
    ScanRunCreate,
    ScanRunListResponse,
    ScanRunResponse,
    ScanRunStatusResponse,
)
from app.services.scope_snapshot import ScopeSnapshotService
from app.services.secret_broker import store_secret
from app.services.ssrf_validation import validate_target_url_ssrf
from app.utils.canonicalization import canonicalize_host, canonicalize_url

router = APIRouter()


@router.post("", response_model=ScanRunResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_scan(
    scan_data: ScanRunCreate,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    if not scan_data.target_id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="target_id required")

    target = (
        await db.execute(select(Target).where(Target.id == scan_data.target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    if scan_data.mode.value == "deep":
        if not settings.scan_deep_enabled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Deep mode is disabled (SCAN_DEEP_ENABLED=false)")
        if not target.verified:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Deep mode requires verified domain ownership")

    if idempotency_key:
        existing = (
            await db.execute(
                select(ScanRun).where(
                    ScanRun.workspace_id == membership.workspace_id,
                    ScanRun.idempotency_key == idempotency_key,
                )
            )
        ).scalar_one_or_none()
        if existing:
            return existing

    default_depth = 3 if scan_data.profile_name == "public-shallow" else settings.scan_max_depth
    profile_snapshot: dict = {
        "profile_name": scan_data.profile_name or "public-standard",
        "max_depth": min(scan_data.max_depth, settings.scan_max_depth) if scan_data.max_depth else default_depth,
        "max_pages": min(scan_data.max_pages, settings.scan_max_pages) if scan_data.max_pages else settings.scan_max_pages,
        "max_requests": settings.scan_max_requests,
        "include_paths": scan_data.include_paths,
        "exclude_paths": scan_data.exclude_paths,
        "rate_limit_rps": min(scan_data.rate_limit_rps or 10, 50),
        "include_auth_header": bool(scan_data.include_auth_header),
        "auth_header_name": scan_data.auth_header_name.strip() if (scan_data.include_auth_header and scan_data.auth_header_name) else None,
        "auth_header_secret_ref": None,
    }
    if scan_data.include_auth_header and scan_data.auth_header_value:
        entry = await store_secret(db, membership.workspace_id, "scan_auth_header", scan_data.auth_header_value)
        profile_snapshot["auth_header_secret_ref"] = entry.secret_ref

    scan_run = ScanRun(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=target.project_id,
        target_id=target.id,
        profile_id=scan_data.profile_id,
        requested_by=membership.user_id,
        mode=scan_data.mode.value,
        state="queued",
        idempotency_key=idempotency_key,
        profile_snapshot=profile_snapshot,
        authorization_record={"authorized": scan_data.confirmation.authorized, "actor_id": str(membership.user_id)},
    )
    db.add(scan_run)
    await db.flush()
    await ScopeSnapshotService.create_snapshot(db, scan_run.id)
    await db.commit()
    await db.refresh(scan_run)

    from app.services.dispatch import dispatch_scan_pipeline
    dispatch_scan_pipeline(str(scan_run.id))

    resp = ScanRunResponse.model_validate(scan_run)
    resp.status_url = f"/api/v1/scans/{scan_run.id}"
    return resp


def _normalize_quick_url(raw_url: str) -> tuple[str, str]:
    return validate_target_url_ssrf(raw_url)


async def _get_or_create_quick_project(db: AsyncSession, workspace_id: UUID) -> Project:
    proj = (
        await db.execute(select(Project).where(Project.workspace_id == workspace_id, Project.slug == "quick-audits"))
    ).scalar_one_or_none()
    if proj:
        return proj
    proj = Project(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        name="Quick Audits",
        slug="quick-audits",
        description="Auto-provisioned project for 1-click website audits.",
        status="active",
    )
    db.add(proj)
    await db.flush()
    return proj


async def _get_or_create_quick_target(
    db: AsyncSession, workspace_id: UUID, project_id: UUID, canonical_url: str, domain: str
) -> Target:
    target = (
        await db.execute(
            select(Target).where(
                Target.workspace_id == workspace_id,
                Target.project_id == project_id,
                Target.domain == domain,
            )
        )
    ).scalar_one_or_none()
    if target:
        return target
    target = Target(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        project_id=project_id,
        domain=domain,
        url=canonical_url,
        canonical_host=domain,
        environment="production",
        verified=False,
        status="active",
    )
    db.add(target)
    await db.flush()
    return target


@router.post("/quick-start", response_model=QuickStartScanResponse, status_code=status.HTTP_202_ACCEPTED)
async def quick_start_scan(
    payload: QuickStartScanRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    if not payload.confirmation.authorized:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Responsible-use authorization is required")

    canonical_url, domain = _normalize_quick_url(payload.url)
    project = await _get_or_create_quick_project(db, membership.workspace_id)
    target = await _get_or_create_quick_target(db, membership.workspace_id, project.id, canonical_url, domain)

    if payload.mode.value == "deep":
        if not settings.scan_deep_enabled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Deep mode is disabled (SCAN_DEEP_ENABLED=false)")
        if not target.verified:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Deep mode requires verified domain ownership")

    if idempotency_key:
        existing = (
            await db.execute(
                select(ScanRun).where(
                    ScanRun.workspace_id == membership.workspace_id,
                    ScanRun.idempotency_key == idempotency_key,
                )
            )
        ).scalar_one_or_none()
        if existing:
            return QuickStartScanResponse(
                scan_id=existing.id, project_id=existing.project_id,
                target_id=existing.target_id, status_url=f"/api/v1/scans/{existing.id}",
            )

    max_pages = (
        min(payload.max_pages, settings.scan_max_pages)
        if payload.max_pages
        else settings.scan_max_pages
    )
    scan_run = ScanRun(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        project_id=project.id,
        target_id=target.id,
        requested_by=membership.user_id,
        mode=payload.mode.value,
        state="queued",
        idempotency_key=idempotency_key,
        profile_snapshot={
            "profile_name": "public-standard" if payload.mode.value == "public" else "deep-authorized",
            "max_depth": settings.scan_max_depth,
            "max_pages": max_pages,
        },
        authorization_record={"authorized": True, "actor_id": str(membership.user_id), "quick_start": True},
    )
    db.add(scan_run)
    await db.flush()
    await ScopeSnapshotService.create_snapshot(db, scan_run.id)
    await db.commit()

    from app.services.dispatch import dispatch_scan_pipeline
    dispatch_scan_pipeline(str(scan_run.id))

    return QuickStartScanResponse(
        scan_id=scan_run.id, project_id=project.id, target_id=target.id, status_url=f"/api/v1/scans/{scan_run.id}",
    )


@router.get("", response_model=ScanRunListResponse)
async def list_scans(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    project_id: Optional[UUID] = Query(default=None),
    limit: int = Query(default=20, le=100),
):
    query = select(ScanRun).where(ScanRun.workspace_id == membership.workspace_id)
    if project_id:
        query = query.where(ScanRun.project_id == project_id)
    result = await db.execute(query.order_by(ScanRun.created_at.desc()).limit(limit))
    return ScanRunListResponse(items=list(result.scalars().all()), next_cursor=None)


@router.get("/{scan_id}", response_model=ScanRunResponse)
async def get_scan(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    scan_run = (
        await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")
    return scan_run


@router.get("/{scan_id}/status", response_model=ScanRunStatusResponse)
async def get_scan_status(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    scan_run = (
        await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")
    cov = float(scan_run.coverage_pct) if scan_run.coverage_pct is not None else None
    cov_status = (scan_run.category_scores or {}).get("coverage_status") or ("measured" if cov is not None else "not_applicable")
    assets_count = (
        await db.execute(
            select(func.count()).select_from(ScanAsset).where(
                ScanAsset.scan_run_id == scan_id,
                ScanAsset.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one()
    jobs = (
        await db.execute(
            select(EngineJob).where(
                EngineJob.scan_run_id == scan_id,
                EngineJob.workspace_id == membership.workspace_id,
            )
        )
    ).scalars().all()
    done_states = {"completed", "passed", "failed", "skipped", "not_tested", "not_applicable"}
    engines_completed = sum(1 for j in jobs if str(j.state).lower() in done_states)
    active_job = next((j.engine for j in jobs if str(j.state).lower() == "running"), None)
    return ScanRunStatusResponse(
        id=scan_run.id,
        state=scan_run.state,
        coverage_pct=cov,
        coverage_status=cov_status,
        risk_score=float(scan_run.risk_score) if scan_run.risk_score is not None else None,
        category_scores=scan_run.category_scores or {},
        formula_version=scan_run.formula_version,
        stop_reason=scan_run.stop_reason,
        completed_at=scan_run.completed_at,
        assets_discovered=int(assets_count or 0),
        engines_completed=engines_completed,
        engines_total=len(jobs),
        active_engine=active_job,
    )


@router.get("/{scan_id}/assets")
async def get_scan_assets(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    scope_disposition: Optional[str] = Query(default=None),
    limit: int = Query(default=100, le=500),
):
    scan_run = (
        await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")

    query = select(ScanAsset).where(ScanAsset.scan_run_id == scan_id, ScanAsset.workspace_id == membership.workspace_id)
    if scope_disposition:
        query = query.where(ScanAsset.scope_disposition == scope_disposition)
    rows = (await db.execute(query.order_by(ScanAsset.depth.asc(), ScanAsset.discovered_at.asc()).limit(limit))).scalars().all()
    return {
        "items": [
            {
                "id": str(a.id),
                "asset_type": a.asset_type,
                "discovered_url": a.discovered_url,
                "canonical_url": a.canonical_url,
                "source": a.source,
                "status_code": a.status_code,
                "content_type": a.content_type,
                "fetch_status": a.fetch_status,
                "scope_disposition": a.scope_disposition,
                "depth": a.depth,
            }
            for a in rows
        ],
        "next_cursor": None,
    }


@router.get("/{scan_id}/coverage")
async def get_scan_coverage(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    """Dedicated Eq. (2) coverage breakdown (null + not_applicable when denominator == 0)."""
    scan_run = (
        await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")

    jobs = (
        await db.execute(
            select(EngineJob).where(EngineJob.scan_run_id == scan_id, EngineJob.workspace_id == membership.workspace_id)
        )
    ).scalars().all()
    scores = scan_run.category_scores or {}
    cov_pct = float(scan_run.coverage_pct) if scan_run.coverage_pct is not None else None
    cov_status = scores.get("coverage_status") or ("measured" if cov_pct is not None else "not_applicable")
    return {
        "scan_run_id": str(scan_run.id),
        "formula_version": scan_run.formula_version,
        "coverage_pct": cov_pct,
        "coverage_status": cov_status,
        "completed_applicable": scores.get("completed_applicable", 0),
        "planned_applicable": scores.get("planned_applicable", 0),
        "categories": scores.get("categories", {}),
        "engines": [
            {"engine": j.engine, "version": j.engine_version, "state": j.state, "error": j.error}
            for j in jobs
        ],
    }


@router.get("/{scan_id}/engines", response_model=list[EngineJobResponse])
async def get_scan_engines(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    if not (await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")
    res = await db.execute(
        select(EngineJob).where(EngineJob.scan_run_id == scan_id, EngineJob.workspace_id == membership.workspace_id)
    )
    return list(res.scalars().all())


@router.get("/{scan_id}/events")
async def get_scan_events(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    limit: int = Query(default=50, le=200),
):
    if not (await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")
    res = await db.execute(
        select(ScanEvent)
        .where(ScanEvent.scan_run_id == scan_id, ScanEvent.workspace_id == membership.workspace_id)
        .order_by(ScanEvent.created_at.asc())
        .limit(limit)
    )
    return {
        "items": [
            {
                "id": str(ev.id),
                "event_type": ev.event_type,
                "actor_service": ev.actor_service,
                "metadata": ev.event_metadata,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in res.scalars().all()
        ],
        "next_cursor": None,
        "has_more": False,
    }


@router.post("/{scan_id}/cancel")
async def cancel_scan(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    scan_run = (
        await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")

    if scan_run.state in ("completed", "completed_with_warnings", "failed", "cancelled", "expired", "rejected"):
        return {"id": str(scan_run.id), "state": scan_run.state, "already_terminal": True}

    scan_run.state = "cancelled"
    scan_run.stop_reason = "operator_cancelled"
    scan_run.completed_at = datetime.now(timezone.utc)
    db.add(
        ScanEvent(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            scan_run_id=scan_run.id,
            event_type="scan.cancelled",
            actor_id=membership.user_id,
            actor_service="api",
            event_metadata={"reason": "Cancelled by operator"},
        )
    )
    await db.commit()
    return {"id": str(scan_run.id), "state": "cancelled"}


@router.post("/{scan_id}/compare")
async def compare_scans(
    scan_id: UUID,
    prior_scan_id: UUID = Query(...),
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    curr = (await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))).scalar_one_or_none()
    prev = (await db.execute(select(ScanRun).where(ScanRun.id == prior_scan_id, ScanRun.workspace_id == membership.workspace_id))).scalar_one_or_none()
    if not curr or not prev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="One or both scan runs not found")

    comparable = (
        curr.target_id == prev.target_id
        and curr.mode == prev.mode
        and curr.formula_version == prev.formula_version
        and curr.scope_hash == prev.scope_hash
        and (curr.engine_versions_snapshot or {}) == (prev.engine_versions_snapshot or {})
    )
    curr_fps = set((await db.execute(select(Finding.fingerprint).join(Occurrence, Occurrence.finding_id == Finding.id).where(Occurrence.scan_run_id == curr.id, Occurrence.workspace_id == membership.workspace_id))).scalars().all())
    prev_fps = set((await db.execute(select(Finding.fingerprint).join(Occurrence, Occurrence.finding_id == Finding.id).where(Occurrence.scan_run_id == prev.id, Occurrence.workspace_id == membership.workspace_id))).scalars().all())

    return {
        "current_scan_id": str(curr.id),
        "prior_scan_id": str(prev.id),
        "directly_comparable": comparable,
        "comparability_warning": None if comparable else "Target, mode, scope hash, engine versions, or formula version differs materially.",
        "new_count": len(curr_fps - prev_fps),
        "resolved_count": len(prev_fps - curr_fps),
        "persisting_count": len(curr_fps & prev_fps),
    }


@router.post("/{scan_id}/reports", status_code=status.HTTP_201_CREATED)
async def generate_scan_report(
    scan_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst", "developer"])),
):
    scan_run = (await db.execute(select(ScanRun).where(ScanRun.id == scan_id, ScanRun.workspace_id == membership.workspace_id))).scalar_one_or_none()
    if not scan_run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scan run not found")

    target = (await db.execute(select(Target).where(Target.id == scan_run.target_id))).scalar_one()
    workspace = (await db.execute(select(Workspace).where(Workspace.id == membership.workspace_id))).scalar_one_or_none()
    project = (await db.execute(select(Project).where(Project.id == scan_run.project_id))).scalar_one_or_none()
    finding_pairs = (
        await db.execute(
            select(Finding, Occurrence)
            .join(Occurrence, Occurrence.finding_id == Finding.id)
            .where(Occurrence.scan_run_id == scan_run.id, Finding.workspace_id == membership.workspace_id)
        )
    ).all()
    engine_jobs = (
        await db.execute(
            select(EngineJob).where(
                EngineJob.scan_run_id == scan_run.id,
                EngineJob.workspace_id == membership.workspace_id,
            )
        )
    ).scalars().all()
    assets_count = (
        await db.execute(
            select(func.count()).select_from(ScanAsset).where(
                ScanAsset.scan_run_id == scan_run.id,
                ScanAsset.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one() or 0
    brand = (
        await db.execute(select(ReportBrandProfile).where(ReportBrandProfile.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()

    max_ver = (await db.execute(select(func.max(Report.version)).where(Report.scan_run_id == scan_run.id))).scalar() or 0
    version = int(max_ver) + 1
    report_id = uuid.uuid4()
    generated_at = datetime.now(timezone.utc)
    storage_key = f"workspaces/{membership.workspace_id}/reports/{scan_run.id}/report-v{version}.pdf"

    from app.services.reporting import build_report_snapshot_payload, generate_frozen_pdf_report, store_artifact_bytes

    snap_payload = build_report_snapshot_payload(
        report_id=str(report_id),
        report_version=version,
        generated_at=generated_at,
        scan_run=scan_run,
        target=target,
        workspace=workspace,
        project=project,
        brand_profile=brand,
        engine_jobs=engine_jobs,
        assets_count=int(assets_count),
        finding_pairs=[(f, occ) for f, occ in finding_pairs],
    )

    report = Report(
        id=report_id,
        workspace_id=membership.workspace_id,
        scan_run_id=scan_run.id,
        format="pdf",
        version=version,
        storage_key=storage_key,
        sha256="",
        status="pending",
        generated_at=generated_at,
    )
    db.add(report)
    await db.flush()
    db.add(
        ReportSnapshot(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            report_id=report.id,
            scan_run_id=scan_run.id,
            snapshot_payload=snap_payload,
            snapshot_sha256=hashlib.sha256(json.dumps(snap_payload, sort_keys=True).encode("utf-8")).hexdigest(),
        )
    )

    try:
        pdf_bytes, pdf_sha256 = generate_frozen_pdf_report(snap_payload)
        store_artifact_bytes(storage_key, pdf_bytes)
        report.sha256 = pdf_sha256
        report.status = "ready"
    except Exception:
        report.status = "failed"

    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="report.generated",
            resource_type="report",
            resource_id=report.id,
            audit_metadata={"scan_run_id": str(scan_run.id), "version": version, "status": report.status, "sha256": report.sha256},
        )
    )
    await db.commit()
    return {"id": str(report.id), "version": version, "status": report.status, "sha256": report.sha256}
