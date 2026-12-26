"""Focused regression tests for QA fixes: sync SSRF 422, cookie/CSRF refresh, share info, findings total."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select

from app.core.config import settings
from app.models.finding import Finding
from app.models.occurrence import Occurrence
from app.models.project import Project
from app.models.scan_run import ScanRun
from app.models.target import Target


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad_url",
    [
        "http://169.254.169.254/latest/meta-data/",
        "http://127.0.0.1:8000/healthz",
        "http://localhost:8000/healthz",
        "http://10.0.0.1/",
    ],
)
async def test_sync_ssrf_blocks_quick_start_and_targets_with_zero_db_rows(
    client: AsyncClient,
    test_session_maker,
    auth_headers,
    monkeypatch,
    bad_url: str,
):
    monkeypatch.setattr(settings, "app_env", "test")

    proj_res = await client.post("/api/v1/projects", json={"name": "SSRF Test"}, headers=auth_headers)
    assert proj_res.status_code == 201
    proj_id = proj_res.json()["id"]

    qs_res = await client.post(
        "/api/v1/scans/quick-start",
        json={"url": bad_url, "mode": "public", "confirmation": {"authorized": True}},
        headers=auth_headers,
    )
    assert qs_res.status_code == 422, qs_res.text
    assert "SSRF policy" in qs_res.json()["detail"]

    tgt_res = await client.post(
        f"/api/v1/projects/{proj_id}/targets",
        json={"url": bad_url, "environment": "production"},
        headers=auth_headers,
    )
    assert tgt_res.status_code == 422, tgt_res.text
    assert "SSRF policy" in tgt_res.json()["detail"]

    async with test_session_maker() as db:
        target_count = (await db.execute(select(func.count()).select_from(Target))).scalar_one()
        scan_count = (await db.execute(select(func.count()).select_from(ScanRun))).scalar_one()
        assert target_count == 0
        assert scan_count == 0


@pytest.mark.asyncio
async def test_cookie_refresh_enforces_csrf_and_rotates_cookies(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "test")
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "cookieref@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Cookie Ref WS",
            "workspace_slug": "cookie-ref-ws",
        },
    )
    assert reg.status_code == 201
    csrf = reg.cookies.get("wa_csrf")
    assert csrf

    # Refresh via cookie without X-CSRF-Token -> 403
    no_csrf = await client.post("/api/v1/auth/refresh", json={}, cookies=dict(reg.cookies))
    assert no_csrf.status_code == 403
    assert no_csrf.json()["code"] == "CSRF_VALIDATION_FAILED"

    # Refresh via cookie with matching X-CSRF-Token -> 200 and rotates cookies
    ok_ref = await client.post(
        "/api/v1/auth/refresh",
        json={},
        cookies=dict(reg.cookies),
        headers={"X-CSRF-Token": csrf},
    )
    assert ok_ref.status_code == 200, ok_ref.text
    assert ok_ref.cookies.get("access_token")
    assert ok_ref.cookies.get("refresh_token")
    assert ok_ref.cookies.get("wa_csrf")


@pytest.mark.asyncio
async def test_findings_total_reflects_full_count_beyond_limit(
    client: AsyncClient,
    test_session_maker,
    auth_headers,
):
    me = (await client.get("/api/v1/auth/me", headers=auth_headers)).json()
    ws_id = uuid.UUID(me["workspace_id"])
    proj = (await client.post("/api/v1/projects", json={"name": "Count P"}, headers=auth_headers)).json()
    proj_id = uuid.UUID(proj["id"])
    tgt = (
        await client.post(
            f"/api/v1/projects/{proj['id']}/targets",
            json={"url": "https://example.com"},
            headers=auth_headers,
        )
    ).json()
    tgt_id = uuid.UUID(tgt["id"])

    scan_id = uuid.uuid4()
    async with test_session_maker() as db:
        db.add(
            ScanRun(
                id=scan_id,
                workspace_id=ws_id,
                project_id=proj_id,
                target_id=tgt_id,
                mode="public",
                state="completed",
            )
        )
        await db.flush()
        for idx in range(15):
            fid = uuid.uuid4()
            db.add(
                Finding(
                    id=fid,
                    workspace_id=ws_id,
                    project_id=proj_id,
                    latest_scan_run_id=scan_id,
                    engine="http_headers",
                    rule_id=f"HDR-{idx:03d}",
                    rule_version="1.0.0",
                    category="security",
                    severity="low",
                    original_severity="low",
                    confidence="high",
                    verification="confirmed",
                    status="new",
                    title=f"Finding {idx}",
                    description="desc",
                    affected_asset="https://example.com/",
                    location_pointer=f"header:{idx}",
                    coverage_completed=True,
                    fingerprint=f"fp-{idx}-{scan_id}",
                )
            )
            await db.flush()
            db.add(
                Occurrence(
                    id=uuid.uuid4(),
                    workspace_id=ws_id,
                    finding_id=fid,
                    scan_run_id=scan_id,
                    target_url="https://example.com/",
                    location=f"header:{idx}",
                    evidence_summary={"header": idx},
                    engine_version="1.0.0",
                    verification="confirmed",
                )
            )
        await db.commit()

    res = await client.get(f"/api/v1/findings?scan_id={scan_id}&limit=10", headers=auth_headers)
    assert res.status_code == 200
    body = res.json()
    assert len(body["items"]) == 10
    assert body["total"] == 15
