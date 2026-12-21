"""Usage Metering, Plan Catalog & Server-Side INR/GST Quote Engine (Stub Provider Adapter)."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.models.operations import UsageRecord

router = APIRouter()

PLANS: dict[str, dict] = {
    "free": {"name": "Free", "monthly_inr": Decimal("0.00"), "monthly_scan_quota": 10},
    "pro": {"name": "Pro", "monthly_inr": Decimal("2499.00"), "monthly_scan_quota": 150},
    "agency": {"name": "Agency", "monthly_inr": Decimal("7999.00"), "monthly_scan_quota": 1000},
}
GST_RATE = Decimal("0.18")


def compute_gst_quote(plan_id: str, seats: int = 1) -> dict:
    """Deterministic Decimal INR + 18% GST calculation."""
    plan = PLANS.get(plan_id)
    if not plan:
        raise ValueError(f"Unknown plan: {plan_id}")
    subtotal = (plan["monthly_inr"] * Decimal(seats)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    gst_amount = (subtotal * GST_RATE).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    total = (subtotal + gst_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "plan_id": plan_id,
        "seats": seats,
        "currency": "INR",
        "subtotal_inr": str(subtotal),
        "gst_rate_pct": "18.00",
        "gst_amount_inr": str(gst_amount),
        "total_inr": str(total),
        "provider": settings.billing_provider,
        "checkout_enabled": settings.billing_provider != "stub",
    }


class QuoteRequest(BaseModel):
    plan_id: str
    seats: int = Field(default=1, ge=1, le=500)


@router.get("/plans")
async def list_plans():
    return {
        "provider": settings.billing_provider,
        "plans": [
            {
                "id": k,
                "name": v["name"],
                "monthly_inr": str(v["monthly_inr"]),
                "monthly_scan_quota": v["monthly_scan_quota"],
            }
            for k, v in PLANS.items()
        ],
    }


@router.post("/quote")
async def calculate_quote(payload: QuoteRequest):
    try:
        return compute_gst_quote(payload.plan_id, payload.seats)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/usage")
async def get_workspace_usage(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    total_scans = (
        await db.execute(
            select(func.coalesce(func.sum(UsageRecord.amount), 0)).where(
                UsageRecord.workspace_id == membership.workspace_id,
                UsageRecord.resource_type == "scan_run",
            )
        )
    ).scalar() or 0
    return {
        "workspace_id": str(membership.workspace_id),
        "scans_consumed": int(total_scans),
        "provider": settings.billing_provider,
    }
