"""Domain Ownership Verification API Routes (no live_check bypass, JSON body tokens)."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.target import Target
from app.services.verification import VerificationService

router = APIRouter()


class VerifyTokenBody(BaseModel):
    token: str = Field(min_length=8, max_length=256)


@router.post("/targets/{target_id}/challenges", status_code=status.HTTP_201_CREATED)
async def create_verification_challenge(
    target_id: UUID,
    challenge_type: str = Query(..., pattern="^(dns_txt|http_file)$"),
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    challenge, token, instruction = await VerificationService.create_challenge(
        db, membership.workspace_id, target_id, challenge_type
    )
    await db.commit()
    return {
        "challenge_id": str(challenge.id),
        "challenge_type": challenge.challenge_type,
        "token": token,
        "instruction": instruction,
        "expires_at": challenge.expires_at.isoformat(),
    }


@router.get("/targets/{target_id}/challenges", status_code=status.HTTP_200_OK)
async def get_verification_status(
    target_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    status_info = await VerificationService.get_challenge_status(db, target_id)
    return {
        "verified": target.verified,
        "verification_method": target.verification_method,
        "challenge": status_info,
    }


@router.post("/targets/{target_id}/verify/dns-txt", status_code=status.HTTP_200_OK)
async def verify_dns_txt(
    target_id: UUID,
    payload: VerifyTokenBody,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    ok = await VerificationService.verify_challenge(db, target, payload.token, "dns_txt", require_live_proof=True)
    if not ok:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token")

    await db.commit()
    return {"verified": True, "verification_method": "dns_txt"}


@router.post("/targets/{target_id}/verify/http-file", status_code=status.HTTP_200_OK)
async def verify_http_file(
    target_id: UUID,
    payload: VerifyTokenBody,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    target = (
        await db.execute(select(Target).where(Target.id == target_id, Target.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target not found")

    ok = await VerificationService.verify_challenge(db, target, payload.token, "http_file", require_live_proof=True)
    if not ok:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token")

    await db.commit()
    return {"verified": True, "verification_method": "http_file"}
