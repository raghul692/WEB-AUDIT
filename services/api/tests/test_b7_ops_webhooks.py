"""Batch B7 tests: HMAC webhooks + SSRF, schedules, CI gates, GST math, deletion legal hold, Ops admin gate."""

from __future__ import annotations

import uuid
from decimal import Decimal

import pytest
from httpx import AsyncClient

from app.api.v1.billing import compute_gst_quote
from app.core.config import settings
from app.models.governance import LegalHold
from app.models.scan_run import ScanRun
from app.models.user import User
from services.orchestrator.app.webhooks import sign_webhook_payload, verify_webhook_signature


def test_webhook_hmac_and_gst_decimal_math():
    raw = b'{"event":"scan.completed","delivery_id":"d1","data":{}}'
    ts = str(int(__import__("time").time()))
    sig = sign_webhook_payload("real-secret-123", ts, "d1", raw)
    assert verify_webhook_signature("real-secret-123", ts, "d1", raw, sig) is True
    assert verify_webhook_signature("wrong-secret", ts, "d1", raw, sig) is False
    assert verify_webhook_signature("real-secret-123", "1000", "d1", raw, sig) is False

    quote = compute_gst_quote("pro", seats=2)
    assert quote["subtotal_inr"] == "4998.00"
    assert quote["gst_amount_inr"] == "899.64"
    assert quote["total_inr"] == "5897.64"
    assert quote["checkout_enabled"] is False


@pytest.mark.asyncio
async def test_webhooks_ci_gates_deletion_and_ops_admin_gate(client: AsyncClient, test_session_maker, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "test")
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "ops7@example.com", "password": "SecurePass123!", "workspace_name": "Ops7", "workspace_slug": "ops7"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    me = (await client.get("/api/v1/auth/me", headers=headers)).json()
    ws_id = me["workspace_id"]

    # Non-platform-admin blocked from /ops/*
    denied_ops = await client.get("/api/v1/ops/workers", headers=headers)
    assert denied_ops.status_code == 403

    # Elevate user to platform admin in DB and verify /ops/* access
    async with test_session_maker() as db:
        from sqlalchemy import select
        u = (await db.execute(select(User).where(User.id == uuid.UUID(me["id"])))).scalar_one()
        u.is_platform_admin = True
        await db.commit()
    ok_ops = await client.get("/api/v1/ops/workers", headers=headers)
    assert ok_ops.status_code == 200

    # Webhook SSRF rejected on registration
    bad_wh = await client.post("/api/v1/webhooks", json={"url": "http://169.254.169.254/hook"}, headers=headers)
    assert bad_wh.status_code == 400

    # Valid webhook + /test endpoint exists (no 404!)
    wh = await client.post("/api/v1/webhooks", json={"url": "https://example.invalid/hook"}, headers=headers)
    assert wh.status_code == 201
    ping = await client.post(f"/api/v1/webhooks/{wh.json()['id']}/test", headers=headers)
    assert ping.status_code == 200
    assert ping.json()["status"] in ("delivered", "failed")

    # CI gate evaluation fails honestly when coverage is null/not_applicable
    proj = (await client.post("/api/v1/projects", json={"name": "CI"}, headers=headers)).json()
    tgt = (await client.post(f"/api/v1/projects/{proj['id']}/targets", json={"url": "https://ci.example.com"}, headers=headers)).json()
    async with test_session_maker() as db:
        sr = ScanRun(id=uuid.uuid4(), workspace_id=uuid.UUID(ws_id), project_id=uuid.UUID(proj["id"]), target_id=uuid.UUID(tgt["id"]), mode="public", state="completed", coverage_pct=None)
        db.add(sr)
        await db.commit()
        sr_id = str(sr.id)

    pol = (await client.post("/api/v1/ci-gates", json={"name": "Release Gate", "min_coverage_pct": 80}, headers=headers)).json()
    ev = await client.post("/api/v1/ci-gates/evaluate", json={"policy_id": pol["id"], "scan_run_id": sr_id}, headers=headers)
    assert ev.status_code == 200
    assert ev.json()["decision"] == "fail"

    # Legal hold blocks deletion request with 409, then succeeds with tombstone receipt once released
    async with test_session_maker() as db:
        hold = LegalHold(id=uuid.uuid4(), workspace_id=uuid.UUID(ws_id), reason="Litigation hold", active=True)
        db.add(hold)
        await db.commit()
        hold_id = hold.id

    blocked = await client.post(f"/api/v1/workspaces/{ws_id}/deletion-request", headers=headers)
    assert blocked.status_code == 409

    async with test_session_maker() as db:
        from sqlalchemy import select
        h = (await db.execute(select(LegalHold).where(LegalHold.id == hold_id))).scalar_one()
        h.active = False
        await db.commit()

    allowed = await client.post(f"/api/v1/workspaces/{ws_id}/deletion-request", headers=headers)
    assert allowed.status_code == 202
    assert len(allowed.json()["receipt_sha256"]) == 64

    # Billing quote & usage endpoints live
    q = await client.post("/api/v1/billing/quote", json={"plan_id": "agency", "seats": 1})
    assert q.status_code == 200 and q.json()["gst_rate_pct"] == "18.00"
