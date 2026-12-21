"""Webhooks CRUD, Encrypted Signing Secret, SSRF Check, /test Ping & Delivery History."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import ActiveMembership, get_current_membership, get_db
from app.core.security import hash_token, require_role
from app.models.operations import WebhookDelivery, WebhookEndpoint
from app.services.secret_broker import decrypt_secret, encrypt_secret
from services.orchestrator.app.webhooks import ALLOWED_WEBHOOK_EVENTS, deliver_webhook
from workers.base.egress_validator import SSRFError, validate_url

router = APIRouter()


class WebhookCreate(BaseModel):
    url: str = Field(min_length=8, max_length=500)
    event_types: list[str] = Field(default_factory=lambda: ["scan.completed", "report.ready"])


class WebhookUpdate(BaseModel):
    url: Optional[str] = Field(default=None, min_length=8, max_length=500)
    event_types: Optional[list[str]] = None
    is_active: Optional[bool] = None


@router.get("")
async def list_webhooks(
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    res = await db.execute(select(WebhookEndpoint).where(WebhookEndpoint.workspace_id == membership.workspace_id))
    return [
        {
            "id": str(w.id),
            "url": w.url,
            "event_types": w.event_types,
            "is_active": w.is_active,
            "last_verified_at": w.last_verified_at.isoformat() if w.last_verified_at else None,
            "created_at": w.created_at.isoformat(),
        }
        for w in res.scalars().all()
    ]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_webhook(
    payload: WebhookCreate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    invalid_events = [e for e in payload.event_types if e not in ALLOWED_WEBHOOK_EVENTS]
    if invalid_events:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported events: {invalid_events}")
    try:
        validate_url(payload.url, resolve_external=False)
    except SSRFError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Webhook URL failed SSRF validation: {exc}") from exc

    signing_secret = secrets.token_urlsafe(32)
    endpoint = WebhookEndpoint(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        url=payload.url,
        secret_ref=f"secret://webhook/{uuid.uuid4()}",
        secret_hash=hash_token(signing_secret),
        encrypted_secret=encrypt_secret(signing_secret),
        event_types=payload.event_types,
        is_active=True,
    )
    db.add(endpoint)
    await db.commit()
    return {
        "id": str(endpoint.id),
        "url": endpoint.url,
        "event_types": endpoint.event_types,
        "signing_secret": signing_secret,  # Displayed once only
        "is_active": endpoint.is_active,
    }


@router.patch("/{webhook_id}")
async def update_webhook(
    webhook_id: UUID,
    payload: WebhookUpdate,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    ep = (
        await db.execute(
            select(WebhookEndpoint).where(
                WebhookEndpoint.id == webhook_id,
                WebhookEndpoint.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not ep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook endpoint not found")

    if payload.url is not None:
        try:
            validate_url(payload.url, resolve_external=False)
        except SSRFError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Webhook URL failed SSRF validation: {exc}") from exc
        ep.url = payload.url
    if payload.event_types is not None:
        invalid_events = [e for e in payload.event_types if e not in ALLOWED_WEBHOOK_EVENTS]
        if invalid_events:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported events: {invalid_events}")
        ep.event_types = payload.event_types
    if payload.is_active is not None:
        ep.is_active = payload.is_active

    await db.commit()
    return {"id": str(ep.id), "url": ep.url, "event_types": ep.event_types, "is_active": ep.is_active}


@router.post("/{webhook_id}/test")
async def test_webhook_endpoint(
    webhook_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin", "analyst"])),
):
    """Send a signed HMAC ping through SSRFSafeHttpClient and record delivery result."""
    ep = (
        await db.execute(
            select(WebhookEndpoint).where(
                WebhookEndpoint.id == webhook_id,
                WebhookEndpoint.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not ep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook endpoint not found")

    raw_secret = decrypt_secret(ep.encrypted_secret) if ep.encrypted_secret else None
    if not raw_secret:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Webhook signing secret unavailable")

    delivery_id = str(uuid.uuid4())
    outcome = await deliver_webhook(
        url=ep.url,
        secret=raw_secret,
        event_type="webhook.test",
        delivery_id=delivery_id,
        payload={"webhook_id": str(ep.id), "ping": True},
    )
    now = datetime.now(timezone.utc)
    if outcome["status"] == "delivered":
        ep.last_verified_at = now
    delivery = WebhookDelivery(
        id=uuid.uuid4(),
        workspace_id=membership.workspace_id,
        webhook_endpoint_id=ep.id,
        event_id=UUID(delivery_id),
        event_type="webhook.test",
        payload_hash=outcome["payload_hash"],
        status=outcome["status"],
        response_code=outcome.get("response_code"),
        response_body=outcome.get("response_body"),
        attempt_number=1,
        completed_at=now,
    )
    db.add(delivery)
    await db.commit()
    return {
        "delivery_id": delivery_id,
        "status": outcome["status"],
        "response_code": outcome.get("response_code"),
    }


@router.delete("/{webhook_id}")
async def delete_webhook(
    webhook_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
    _: dict = Depends(require_role(["owner", "admin"])),
):
    ep = (
        await db.execute(
            select(WebhookEndpoint).where(
                WebhookEndpoint.id == webhook_id,
                WebhookEndpoint.workspace_id == membership.workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not ep:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook endpoint not found")
    await db.delete(ep)
    await db.commit()
    return {"deleted": True, "id": str(webhook_id)}


@router.get("/{webhook_id}/deliveries")
async def list_webhook_deliveries(
    webhook_id: UUID,
    db: AsyncSession = Depends(get_db),
    membership: ActiveMembership = Depends(get_current_membership),
):
    res = await db.execute(
        select(WebhookDelivery)
        .where(
            WebhookDelivery.webhook_endpoint_id == webhook_id,
            WebhookDelivery.workspace_id == membership.workspace_id,
        )
        .order_by(WebhookDelivery.tried_at.desc())
        .limit(50)
    )
    return [
        {
            "id": str(d.id),
            "event_type": d.event_type,
            "status": d.status,
            "response_code": d.response_code,
            "attempt_number": d.attempt_number,
            "tried_at": d.tried_at.isoformat(),
        }
        for d in res.scalars().all()
    ]
