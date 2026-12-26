"""Frozen PDF Reports, Legal-Hold Deletes & Passphrase Share Links (DEF-S2-05 Fixed)."""

from __future__ import annotations

import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import constant_time_equals, hash_token, require_role
from app.db.rls import resolve_share_link_workspace, set_rls_context
from app.models.audit_log import AuditLog
from app.models.governance import EvidenceAccessEvent, LegalHold
from app.models.report import Report, ReportShareLink
from app.services.rate_limit import check_rate_limit

router = APIRouter()
logger = logging.getLogger(__name__)


class ShareLinkCreate(BaseModel):
    expires_hours: int = Field(default=24, ge=1, le=168)
    max_downloads: Optional[int] = Field(default=10, ge=1, le=100)
    passphrase: Optional[str] = Field(default=None, min_length=4, max_length=128)


class SharedReportDownloadRequest(BaseModel):
    passphrase: Optional[str] = Field(default=None, max_length=128)


@router.get("")
async def list_reports(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    scan_id: Optional[UUID] = Query(default=None),
    limit: int = Query(default=20, le=100),
):
    query = select(Report).where(Report.workspace_id == membership.workspace_id)
    if scan_id:
        query = query.where(Report.scan_run_id == scan_id)
    res = await db.execute(query.order_by(Report.created_at.desc()).limit(limit))
    return [
        {
            "id": str(r.id),
            "scan_run_id": str(r.scan_run_id),
            "format": r.format,
            "version": r.version,
            "sha256": r.sha256,
            "status": r.status,
            "generated_at": r.generated_at.isoformat(),
            "created_at": r.created_at.isoformat(),
        }
        for r in res.scalars().all()
    ]


@router.get("/{report_id}")
async def get_report(
    report_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    report = (
        await db.execute(
            select(Report).where(Report.id == report_id, Report.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")
    return {
        "id": str(report.id),
        "scan_run_id": str(report.scan_run_id),
        "format": report.format,
        "version": report.version,
        "sha256": report.sha256,
        "status": report.status,
        "generated_at": report.generated_at.isoformat(),
    }


@router.get("/{report_id}/download")
async def download_report(
    report_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    report = (
        await db.execute(
            select(Report).where(Report.id == report_id, Report.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")
    if report.status != "ready":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Report is not ready (status={report.status})")

    from app.services.reporting import read_artifact_bytes
    pdf_bytes = read_artifact_bytes(report.storage_key)
    if pdf_bytes is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report artifact missing")

    req_id = getattr(request.state, "request_id", None)
    db.add(
        EvidenceAccessEvent(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            report_id=report.id,
            actor_id=membership.user_id,
            actor_label=membership.role,
            action="report_downloaded",
            request_id=req_id,
        )
    )
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="report.exported",
            resource_type="report",
            resource_id=report.id,
            request_id=req_id,
            audit_metadata={"sha256": report.sha256},
        )
    )
    await db.commit()

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="website-audit-report-{report.id}.pdf"',
            "X-Report-SHA256": report.sha256,
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/{report_id}")
async def delete_report(
    report_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    hold = (
        await db.execute(
            select(LegalHold).where(LegalHold.workspace_id == membership.workspace_id, LegalHold.active.is_(True))
        )
    ).scalars().first()
    if hold:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Deletion blocked by active legal hold")

    report = (
        await db.execute(
            select(Report).where(Report.id == report_id, Report.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")

    try:
        from services.orchestrator.app.reporting import delete_artifact_bytes
        delete_artifact_bytes(report.storage_key)
    except Exception as exc:
        logger.warning("Failed to delete report artifact %s: %s", report.storage_key, exc)

    await db.delete(report)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="report.deleted",
            resource_type="report",
            resource_id=report_id,
        )
    )
    await db.commit()
    return {"deleted": True, "report_id": str(report_id)}


@router.get("/{report_id}/share-links")
async def list_share_links(
    report_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    rows = (
        await db.execute(
            select(ReportShareLink)
            .where(
                ReportShareLink.report_id == report_id,
                ReportShareLink.workspace_id == membership.workspace_id,
            )
            .order_by(ReportShareLink.created_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": str(l.id),
            "report_id": str(l.report_id),
            "has_passphrase": bool(l.passphrase_hash),
            "max_downloads": l.max_downloads,
            "download_count": l.download_count,
            "expires_at": l.expires_at.isoformat(),
            "revoked_at": l.revoked_at.isoformat() if l.revoked_at else None,
            "created_at": l.created_at.isoformat(),
        }
        for l in rows
    ]


@router.post("/{report_id}/share-links", status_code=status.HTTP_201_CREATED)
async def create_share_link(
    report_id: UUID,
    payload: ShareLinkCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    report = (
        await db.execute(
            select(Report).where(Report.id == report_id, Report.workspace_id == membership.workspace_id)
        )
    ).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")

    raw_token = secrets.token_urlsafe(32)
    link = ReportShareLink(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        report_id=report_id,
        token_hash=hash_token(raw_token),
        passphrase_hash=hash_token(payload.passphrase) if payload.passphrase else None,
        max_downloads=payload.max_downloads,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=payload.expires_hours),
        created_by=membership.user_id,
    )
    db.add(link)
    await db.commit()
    return {
        "id": str(link.id),
        "token": raw_token,
        "share_url": f"/shared/{raw_token}",
        "expires_at": link.expires_at.isoformat(),
        "max_downloads": link.max_downloads,
        "has_passphrase": bool(link.passphrase_hash),
    }


@router.delete("/{report_id}/share-links/{link_id}")
async def revoke_share_link(
    report_id: UUID,
    link_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    link = (
        await db.execute(
            select(ReportShareLink).where(
                ReportShareLink.id == link_id,
                ReportShareLink.report_id == report_id,
                ReportShareLink.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share link not found")
    link.revoked_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action="report.share_link_revoked",
            resource_type="report_share_link",
            resource_id=link.id,
        )
    )
    await db.commit()
    return {"revoked": True, "id": str(link_id)}


async def _load_active_share_link(
    db: AsyncSession,
    token: str,
) -> ReportShareLink:
    """Resolve and validate a guest share link token without consuming a download."""
    token_digest = hash_token(token)
    ws_id = await resolve_share_link_workspace(db, token_digest)
    if not ws_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share link invalid")
    await set_rls_context(db, workspace_id=ws_id)

    link = (
        await db.execute(select(ReportShareLink).where(ReportShareLink.token_hash == token_digest))
    ).scalar_one_or_none()
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share link invalid")
    if link.revoked_at is not None:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Share link has been revoked")

    now = datetime.now(timezone.utc)
    exp = link.expires_at.replace(tzinfo=timezone.utc) if link.expires_at.tzinfo is None else link.expires_at
    if exp < now:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Share link expired")
    if link.max_downloads is not None and link.download_count >= link.max_downloads:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Share link download limit reached")
    return link


@router.get("/shared/{token}/info")
async def get_shared_report_info(
    token: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Inspect guest share link status & passphrase requirement without triggering a 403."""
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"shared_report_info:{client_ip}:{token[:12]}", max_requests=30, window_seconds=60)
    link = await _load_active_share_link(db, token)
    return {
        "valid": True,
        "has_passphrase": bool(link.passphrase_hash),
        "expires_at": link.expires_at.isoformat(),
        "max_downloads": link.max_downloads,
        "download_count": link.download_count,
    }


@router.post("/shared/{token}/download")
async def download_shared_report_secure(
    token: str,
    payload: SharedReportDownloadRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Secure guest report download: passphrase in POST JSON body (DEF-S2-05), rate-limited, audited."""
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"shared_report:{client_ip}:{token[:12]}", max_requests=20, window_seconds=60)

    link = await _load_active_share_link(db, token)

    if link.passphrase_hash:
        candidate = hash_token(payload.passphrase or "")
        if not constant_time_equals(candidate, link.passphrase_hash):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid passphrase")

    report = (await db.execute(select(Report).where(Report.id == link.report_id))).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")

    from app.services.reporting import read_artifact_bytes
    pdf_bytes = read_artifact_bytes(report.storage_key)
    if pdf_bytes is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report artifact missing")

    link.download_count += 1
    db.add(
        EvidenceAccessEvent(
            id=uuid.uuid4(),
            workspace_id=link.workspace_id,
            report_id=report.id,
            actor_label="external_guest_share_link",
            action="shared_report_downloaded",
            request_id=getattr(request.state, "request_id", None),
            event_metadata={"share_link_id": str(link.id)},
        )
    )
    await db.commit()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="website-audit-shared-{report.id}.pdf"',
            "X-Report-SHA256": report.sha256,
            "X-Content-Type-Options": "nosniff",
        },
    )
