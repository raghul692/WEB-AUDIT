"""Batch B7 tests: HMAC webhooks + SSRF, schedules, CI gates, deletion legal hold, Ops admin gate."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.models.governance import LegalHold
from app.models.scan_run import ScanRun
from app.models.user import User
from services.orchestrator.app.webhooks import sign_webhook_payload, verify_webhook_signature


def test_webhook_hmac_verification():
    raw = b'{"event":"scan.completed","delivery_id":"d1","data":{}}'
    ts = str(int(__import__("time").time()))
    sig = sign_webhook_payload("real-secret-123", ts, "d1", raw)
    assert verify_webhook_signature("real-secret-123", ts, "d1", raw, sig) is True
    assert verify_webhook_signature("wrong-secret", ts, "d1", raw, sig) is False
    assert verify_webhook_signature("real-secret-123", "1000", "d1", raw, sig) is False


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

    # Billing endpoints removed (100% free platform) -> clean 404
    assert (await client.get("/api/v1/billing/plans")).status_code == 404
    assert (await client.post("/api/v1/billing/quote", json={"plan_id": "agency", "seats": 1})).status_code == 404
    assert (await client.get("/api/v1/billing/usage", headers=headers)).status_code == 404

    # CI gate PATCH & DELETE persistence
    upd_pol = await client.patch(f"/api/v1/ci-gates/{pol['id']}", json={"max_high": 3, "min_coverage_pct": 90}, headers=headers)
    assert upd_pol.status_code == 200
    assert upd_pol.json()["max_high"] == 3
    del_pol = await client.delete(f"/api/v1/ci-gates/{pol['id']}", headers=headers)
    assert del_pol.status_code == 200

    # Schedule create, PATCH toggle, and DELETE persistence
    sch = await client.post(
        "/api/v1/schedules",
        json={"target_id": tgt["id"], "name": "Daily Check", "cron_expression": "0 3 * * *"},
        headers=headers,
    )
    assert sch.status_code == 201
    sch_id = sch.json()["id"]
    toggled = await client.patch(f"/api/v1/schedules/{sch_id}", json={"enabled": False}, headers=headers)
    assert toggled.status_code == 200
    assert toggled.json()["enabled"] is False
    del_sch = await client.delete(f"/api/v1/schedules/{sch_id}", headers=headers)
    assert del_sch.status_code == 200

    # Workspace settings & personal account preferences persist across reloads
    ws_patch = await client.patch(
        f"/api/v1/workspaces/{ws_id}",
        json={"name": "Ops7 Updated", "data_region": "ap-south-1", "require_mfa": True, "enforce_sso": True},
        headers=headers,
    )
    assert ws_patch.status_code == 200
    assert ws_patch.json()["data_region"] == "ap-south-1"
    assert ws_patch.json()["require_mfa"] is True

    pref_patch = await client.patch(
        "/api/v1/auth/me/preferences",
        json={"timezone": "Asia/Kolkata", "landing_route": "/dashboard/findings", "critical_alerts": False},
        headers=headers,
    )
    assert pref_patch.status_code == 200
    me_after = (await client.get("/api/v1/auth/me", headers=headers)).json()
    assert me_after["workspace_data_region"] == "ap-south-1"
    assert me_after["workspace_require_mfa"] is True
    assert me_after["preferences"]["landing_route"] == "/dashboard/findings"
    assert me_after["preferences"]["critical_alerts"] is False


def test_redis_sliding_window_rate_limiter():
    from fastapi import HTTPException
    from app.services.rate_limit import check_rate_limit

    class _FakeRedis:
        def __init__(self):
            self.hits = 0

        def eval(self, _script, _numkeys, _key, _now_ms, _window_ms, limit, _member):
            self.hits += 1
            if self.hits <= int(limit):
                return [1, 0]
            return [0, 12]

    fake = _FakeRedis()
    check_rate_limit("redis-test", max_requests=2, window_seconds=60, redis_client=fake)
    check_rate_limit("redis-test", max_requests=2, window_seconds=60, redis_client=fake)
    with pytest.raises(HTTPException) as exc:
        check_rate_limit("redis-test", max_requests=2, window_seconds=60, redis_client=fake)
    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "12"


def test_redis_rate_limiter_auth_url_timeouts_and_fallback(monkeypatch):
    from fastapi import HTTPException
    from app.services import rate_limit

    captured: dict = {}

    class _TimeoutRedis:
        def eval(self, *_args, **_kwargs):
            raise TimeoutError("Redis socket timed out")

    def fake_from_url(url, **kwargs):
        captured["url"] = url
        captured["kwargs"] = kwargs
        return _TimeoutRedis()

    monkeypatch.setattr(rate_limit.settings, "app_env", "production")
    monkeypatch.setattr(rate_limit.settings, "redis_url", "redis://:super-secret@redis:6379/0")
    monkeypatch.setattr(rate_limit, "_REDIS_CLIENT", None)
    monkeypatch.setattr(rate_limit, "_REDIS_INIT_FAILED", False)
    rate_limit.reset_rate_limits()

    import redis

    monkeypatch.setattr(redis.Redis, "from_url", staticmethod(fake_from_url))

    # First two requests succeed via bounded in-memory fallback when Redis times out; third raises 429
    rate_limit.check_rate_limit("auth-redis-test", max_requests=2, window_seconds=60)
    rate_limit.check_rate_limit("auth-redis-test", max_requests=2, window_seconds=60)
    with pytest.raises(HTTPException) as exc:
        rate_limit.check_rate_limit("auth-redis-test", max_requests=2, window_seconds=60)
    assert exc.value.status_code == 429
    assert captured["url"] == "redis://:super-secret@redis:6379/0"
    assert captured["kwargs"]["socket_connect_timeout"] == 1.0
    assert captured["kwargs"]["socket_timeout"] == 1.0
    assert captured["kwargs"]["retry_on_timeout"] is False

    monkeypatch.setattr(rate_limit, "_REDIS_CLIENT", None)
    monkeypatch.setattr(rate_limit, "_REDIS_INIT_FAILED", False)
    rate_limit.reset_rate_limits()
