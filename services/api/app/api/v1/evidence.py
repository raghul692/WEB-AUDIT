"""Sanitized Evidence Vault, Safe Streaming & Append-Only Access Log Endpoints."""

from __future__ import annotations

import uuid
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.models.audit_log import AuditLog
from app.models.evidence_artifact import EvidenceArtifact
from app.models.governance import EvidenceAccessEvent

router = APIRouter()

_SAFE_EXTENSIONS = {
    "application/json": "json",
    "text/plain": "txt",
    "application/pdf": "pdf",
    "image/png": "png",
    "image/jpeg": "jpg",
}


def _safe_media_type(raw_ctype: str) -> tuple[str, str]:
    lower = (raw_ctype or "").lower().split(";", 1)[0].strip()
    if "html" in lower or "svg" in lower or "javascript" in lower or "xml" in lower:
        return "application/octet-stream", "txt"
    return (lower, _SAFE_EXTENSIONS[lower]) if lower in _SAFE_EXTENSIONS else ("application/octet-stream", "bin")


async def _log_access(
    db: AsyncSession,
    membership: ActiveMembership,
    artifact_id: UUID,
    action: str,
    request_id: Optional[str],
) -> None:
    db.add(
        EvidenceAccessEvent(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            artifact_id=artifact_id,
            actor_id=membership.user_id,
            actor_label=membership.role,
            action=action,
            request_id=request_id,
        )
    )
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            actor_id=membership.user_id,
            action=f"evidence.{action}",
            resource_type="evidence_artifact",
            resource_id=artifact_id,
            request_id=request_id,
        )
    )


@router.get("")
async def list_evidence_artifacts(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    scan_id: Optional[UUID] = Query(default=None),
    limit: int = Query(default=50, le=200),
):
    query = select(EvidenceArtifact).where(EvidenceArtifact.workspace_id == membership.workspace_id)
    if scan_id:
        query = query.where(EvidenceArtifact.scan_run_id == scan_id)
    rows = (await db.execute(query.order_by(EvidenceArtifact.created_at.desc()).limit(limit))).scalars().all()
    return {
        "items": [
            {
                "id": str(a.id),
                "scan_run_id": str(a.scan_run_id),
                "occurrence_id": str(a.occurrence_id),
                "content_type": a.content_type,
                "sanitized": a.sanitized,
                "redaction_state": a.redaction_state,
                "size_bytes": a.size_bytes,
                "sha256": a.sha256,
                "created_at": a.created_at.isoformat(),
            }
            for a in rows
        ],
        "next_cursor": None,
    }


@router.get("/access-log")
async def list_workspace_evidence_access_log(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    limit: int = Query(default=50, le=200),
):
    rows = (
        await db.execute(
            select(EvidenceAccessEvent)
            .where(EvidenceAccessEvent.workspace_id == membership.workspace_id)
            .order_by(EvidenceAccessEvent.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    return [
        {
            "id": str(ev.id),
            "artifact_id": str(ev.artifact_id) if ev.artifact_id else None,
            "report_id": str(ev.report_id) if ev.report_id else None,
            "actor_id": str(ev.actor_id) if ev.actor_id else None,
            "actor_label": ev.actor_label,
            "action": ev.action,
            "request_id": ev.request_id,
            "created_at": ev.created_at.isoformat(),
        }
        for ev in rows
    ]


@router.get("/{artifact_id}/access-log")
async def list_artifact_access_log(
    artifact_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    rows = (
        await db.execute(
            select(EvidenceAccessEvent)
            .where(
                EvidenceAccessEvent.workspace_id == membership.workspace_id,
                EvidenceAccessEvent.artifact_id == artifact_id,
            )
            .order_by(EvidenceAccessEvent.created_at.desc())
            .limit(100)
        )
    ).scalars().all()
    return [
        {
            "id": str(ev.id),
            "actor_id": str(ev.actor_id) if ev.actor_id else None,
            "actor_label": ev.actor_label,
            "action": ev.action,
            "request_id": ev.request_id,
            "created_at": ev.created_at.isoformat(),
        }
        for ev in rows
    ]


@router.get("/{artifact_id}")
async def get_evidence_artifact(
    artifact_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    artifact = (
        await db.execute(
            select(EvidenceArtifact).where(
                EvidenceArtifact.id == artifact_id,
                EvidenceArtifact.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not artifact:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence artifact not found")

    await _log_access(db, membership, artifact.id, "viewed", getattr(request.state, "request_id", None))
    await db.commit()
    return {
        "id": str(artifact.id),
        "scan_run_id": str(artifact.scan_run_id),
        "occurrence_id": str(artifact.occurrence_id),
        "content_type": artifact.content_type,
        "sanitized": artifact.sanitized,
        "redaction_state": artifact.redaction_state,
        "size_bytes": artifact.size_bytes,
        "sha256": artifact.sha256,
        "created_at": artifact.created_at.isoformat(),
    }


@router.get("/{artifact_id}/content")
async def stream_evidence_content(
    artifact_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    """Stream sanitized evidence artifact safely (never inline HTML/SVG; always audited)."""
    artifact = (
        await db.execute(
            select(EvidenceArtifact).where(
                EvidenceArtifact.id == artifact_id,
                EvidenceArtifact.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not artifact:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence artifact not found")

    from app.services.reporting import read_artifact_bytes
    content = read_artifact_bytes(artifact.storage_key)
    if content is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Artifact object not found")

    await _log_access(db, membership, artifact.id, "downloaded", getattr(request.state, "request_id", None))
    await db.commit()

    safe_ctype, ext = _safe_media_type(artifact.content_type)
    return Response(
        content=content,
        media_type=safe_ctype,
        headers={
            "Content-Disposition": f'attachment; filename="evidence-{artifact.id}.{ext}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
