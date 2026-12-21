"""Agency Report Brand Profile CRUD."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import require_role
from app.models.governance import ReportBrandProfile

router = APIRouter()


class BrandProfileUpsert(BaseModel):
    agency_name: str = Field(min_length=1, max_length=120)
    accent_hex: str = Field(default="#C79056", pattern="^#[0-9A-Fa-f]{6}$")
    footer_disclaimer: Optional[str] = Field(default=None, max_length=500)


@router.get("")
async def get_brand_profile(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    profile = (
        await db.execute(select(ReportBrandProfile).where(ReportBrandProfile.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if not profile:
        return None
    return {
        "id": str(profile.id),
        "agency_name": profile.agency_name,
        "accent_hex": profile.accent_hex,
        "footer_disclaimer": profile.footer_disclaimer,
    }


@router.put("")
async def upsert_brand_profile(
    payload: BrandProfileUpsert,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    profile = (
        await db.execute(select(ReportBrandProfile).where(ReportBrandProfile.workspace_id == membership.workspace_id))
    ).scalar_one_or_none()
    if profile:
        profile.agency_name = payload.agency_name.strip()
        profile.accent_hex = payload.accent_hex
        profile.footer_disclaimer = payload.footer_disclaimer
    else:
        profile = ReportBrandProfile(
            id=uuid.uuid4(),
            workspace_id=membership.workspace_id,
            agency_name=payload.agency_name.strip(),
            accent_hex=payload.accent_hex,
            footer_disclaimer=payload.footer_disclaimer,
        )
        db.add(profile)
    await db.commit()
    return {
        "id": str(profile.id),
        "agency_name": profile.agency_name,
        "accent_hex": profile.accent_hex,
        "footer_disclaimer": profile.footer_disclaimer,
    }
