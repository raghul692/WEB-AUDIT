"""Batch B6 tests: 9-status governance, not_reproducible!=resolved, target-pinned retest, PDF, share links."""

from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.models.finding import Finding
from app.models.project import Project
from app.models.scan_run import ScanRun
from app.models.target import Target
from app.models.workspace import Workspace


@pytest.mark.asyncio
async def test_9_status_governance_and_not_reproducible_blocked(client: AsyncClient, test_session_maker, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "test")
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "gov6@example.com", "password": "SecurePass123!", "workspace_name": "Gov6", "workspace_slug": "gov6"},
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    me = (await client.get("/api/v1/auth/me", headers=headers)).json()
    ws_id = uuid.UUID(me["workspace_id"])

    async with test_session_maker() as db:
        proj = Project(id=uuid.uuid4(), workspace_id=ws_id, name="P", slug="p")
        t1 = Target(id=uuid.uuid4(), workspace_id=ws_id, project_id=proj.id, domain="first.test", url="https://first.test", canonical_host="first.test")
        t2 = Target(id=uuid.uuid4(), workspace_id=ws_id, project_id=proj.id, domain="second.test", url="https://second.test", canonical_host="second.test")
        sr = ScanRun(id=uuid.uuid4(), workspace_id=ws_id, project_id=proj.id, target_id=t2.id, mode="public", state="completed", scope_hash="abc")
        finding = Finding(
            id=uuid.uuid4(),
            workspace_id=ws_id,
            project_id=proj.id,
            latest_scan_run_id=sr.id,
            engine="http_headers",
            rule_id="SEC-HDR-001",
            rule_version="1.0.0",
            category="security",
            severity="high",
            original_severity="high",
            confidence="high",
            verification="not_reproducible",
            status="new",
            title="Missing HSTS",
            description="No HSTS header observed.",
            affected_asset="https://second.test/",
            location_pointer="header:strict-transport-security",
            coverage_completed=True,
            fingerprint=hashlib.sha256(b"fp-b6").hexdigest(),
        )
        db.add_all([proj, t1, t2, sr, finding])
        await db.commit()
        f_id = str(finding.id)
        t2_id = str(t2.id)
        sr_id = str(sr.id)

    # `not_reproducible` alone MUST NOT allow direct PATCH to `resolved`
    blocked = await client.patch(f"/api/v1/findings/{f_id}", json={"status": "resolved"}, headers=headers)
    assert blocked.status_code == 400
    assert "not_reproducible" in blocked.json()["message"]

    # `accepted` (9th workflow status) works
    acc = await client.patch(f"/api/v1/findings/{f_id}", json={"status": "accepted"}, headers=headers)
    assert acc.status_code == 200
    assert acc.json()["status"] == "accepted"

    # Severity override preserves original_severity forever
    ov = await client.patch(
        f"/api/v1/findings/{f_id}",
        json={"severity": "medium", "rationale": "Compensating WAF control verified"},
        headers=headers,
    )
    assert ov.status_code == 200
    assert ov.json()["severity"] == "medium"
    assert ov.json()["original_severity"] == "high"

    # Retest pins to finding's ACTUAL target (t2, not t1!)
    rt = await client.post(f"/api/v1/findings/{f_id}/retests", headers=headers)
    assert rt.status_code == 202
    assert rt.json()["target_id"] == t2_id

    # Manual resolution with rationale works
    res = await client.patch(
        f"/api/v1/findings/{f_id}",
        json={"status": "resolved", "manual_resolution_approved": True, "rationale": "Confirmed HSTS deployed at edge proxy"},
        headers=headers,
    )
    assert res.status_code == 200
    assert res.json()["status"] == "resolved"

    # Dedicated coverage + assets endpoints return honest null/not_applicable when denominator == 0
    cov = await client.get(f"/api/v1/scans/{sr_id}/coverage", headers=headers)
    assert cov.status_code == 200
    assert cov.json()["coverage_pct"] is None
    assert cov.json()["coverage_status"] == "not_applicable"
    assets = await client.get(f"/api/v1/scans/{sr_id}/assets", headers=headers)
    assert assets.status_code == 200

    # Generate frozen PDF report + DEF-S2-05 POST body passphrase share link + revoke 410
    rep = await client.post(f"/api/v1/scans/{sr_id}/reports", headers=headers)
    assert rep.status_code == 201
    rep_id = rep.json()["id"]
    assert rep.json()["status"] == "ready"
    assert len(rep.json()["sha256"]) == 64

    link = await client.post(
        f"/api/v1/reports/{rep_id}/share-links",
        json={"expires_hours": 12, "max_downloads": 2, "passphrase": "secret-passphrase"},
        headers=headers,
    )
    assert link.status_code == 201
    token = link.json()["token"]

    listed = await client.get(f"/api/v1/reports/{rep_id}/share-links", headers=headers)
    assert listed.status_code == 200 and len(listed.json()) == 1

    bad_pass = await client.post(f"/api/v1/reports/shared/{token}/download", json={"passphrase": "wrong"})
    assert bad_pass.status_code == 403

    good_dl = await client.post(f"/api/v1/reports/shared/{token}/download", json={"passphrase": "secret-passphrase"})
    assert good_dl.status_code == 200
    assert good_dl.content.startswith(b"%PDF-")
    assert good_dl.headers.get("X-Report-SHA256") == rep.json()["sha256"]

    # Revoke -> 410 Gone
    rev = await client.delete(f"/api/v1/reports/{rep_id}/share-links/{link.json()['id']}", headers=headers)
    assert rev.status_code == 200
    gone = await client.post(f"/api/v1/reports/shared/{token}/download", json={"passphrase": "secret-passphrase"})
    assert gone.status_code == 410

    # Evidence access log records downloads
    ev_log = await client.get("/api/v1/evidence/access-log", headers=headers)
    assert ev_log.status_code == 200
    assert any(e["action"] == "shared_report_downloaded" for e in ev_log.json())
