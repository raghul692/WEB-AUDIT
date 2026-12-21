"""Workspace Deletion Lifecycle, Legal-Hold Enforcement & Tombstone Receipts."""

from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import (
    ActiveMembership,
    get_current_membership,
    get_db,
    verify_mfa_step_up_if_enabled,
)
from app.core.security import require_role
from app.models.governance import DeletionRequest, DeletionTombstone, LegalHold, SecretVaultEntry

router = APIRouter()


@router.get("/{workspace_id}/deletion-request")
async def get_deletion_status(
    workspace_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    if workspace_id != membership.workspace_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-workspace access denied")
    rows = (
        await db.execute(
            select(DeletionRequest)
            .where(DeletionRequest.workspace_id == workspace_id)
            .order_by(DeletionRequest.created_at.desc())
        )
    ).scalars().all()
    hold = (
        await db.execute(select(LegalHold).where(LegalHold.workspace_id == workspace_id, LegalHold.active.is_(True)))
    ).scalars().first()
    return {
        "legal_hold_active": hold is not None,
        "legal_hold_reason": hold.reason if hold else None,
        "requests": [
            {
                "id": str(r.id),
                "status": r.status,
                "stages": r.stages,
                "blocked_reason": r.blocked_reason,
                "completed_at": r.completed_at.isoformat() if r.completed_at else None,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }


@router.post("/{workspace_id}/deletion-request", status_code=status.HTTP_202_ACCEPTED)
async def request_workspace_deletion(
    workspace_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner"])),
):
    """Initiate workspace deletion (blocked by active legal hold; writes immutable tombstone on completion)."""
    if workspace_id != membership.workspace_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-workspace access denied")
    await verify_mfa_step_up_if_enabled(request, db, membership.user_id)

    hold = (
        await db.execute(select(LegalHold).where(LegalHold.workspace_id == workspace_id, LegalHold.active.is_(True)))
    ).scalars().first()
    if hold:
        req = DeletionRequest(
            id=uuid.uuid4(),
            workspace_id=workspace_id,
            requested_by=membership.user_id,
            status="blocked_legal_hold",
            blocked_reason=hold.reason,
            stages=[{"stage": "legal_hold_check", "state": "blocked"}],
        )
        db.add(req)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Workspace deletion blocked by active legal hold: {hold.reason}",
        )

    now = datetime.now(timezone.utc)
    secrets_rows = (
        await db.execute(
            select(SecretVaultEntry).where(
                SecretVaultEntry.workspace_id == workspace_id,
                SecretVaultEntry.revoked_at.is_(None),
            )
        )
    ).scalars().all()
    for s in secrets_rows:
        s.revoked_at = now

    ws_hash = hashlib.sha256(str(workspace_id).encode("utf-8")).hexdigest()
    receipt_hash = hashlib.sha256(f"{ws_hash}:{now.isoformat()}:{len(secrets_rows)}".encode("utf-8")).hexdigest()
    tombstone = (
        await db.execute(select(DeletionTombstone).where(DeletionTombstone.workspace_id_hash == ws_hash))
    ).scalar_one_or_none()
    if not tombstone:
        tombstone = DeletionTombstone(
            id=uuid.uuid4(),
            workspace_id_hash=ws_hash,
            purged_objects_count=0,
            purged_secrets_count=len(secrets_rows),
            receipt_sha256=receipt_hash,
        )
        db.add(tombstone)

    req = DeletionRequest(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        requested_by=membership.user_id,
        status="scheduled",
        stages=[
            {"stage": "legal_hold_check", "state": "passed"},
            {"stage": "revoke_secrets", "state": "completed", "count": len(secrets_rows)},
            {"stage": "purge_objects_and_rows", "state": "pending_worker"},
            {"stage": "tombstone_receipt", "state": "issued", "receipt_sha256": tombstone.receipt_sha256},
        ],
    )
    db.add(req)
    await db.commit()
    return {
        "id": str(req.id),
        "status": req.status,
        "receipt_sha256": tombstone.receipt_sha256,
        "stages": req.stages,
    }
