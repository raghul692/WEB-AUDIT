"""Batch B2 security tests: rotation/reuse, logout revocation, CSRF, MFA, DEF-S2-05, RBAC, audit forgery."""

from __future__ import annotations

import os

import pyotp
import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.services.email import clear_test_outbox, get_test_outbox
from app.services.rate_limit import reset_rate_limits


@pytest.fixture(autouse=True)
def _reset_test_env(monkeypatch):
    monkeypatch.setattr(settings, "app_env", "test")
    clear_test_outbox()
    reset_rate_limits()
    yield
    clear_test_outbox()


async def _register(client: AsyncClient, email: str, slug: str, password: str = "SecurePass123!"):
    resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "workspace_name": slug.title(),
            "workspace_slug": slug,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp


@pytest.mark.asyncio
async def test_refresh_rotation_and_reuse_detection_and_logout(client: AsyncClient):
    reg = await _register(client, "rot@example.com", "rot-ws")
    tokens = reg.json()
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    # Rotate once -> succeeds
    r1 = await client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r1.status_code == 200
    new_tokens = r1.json()
    assert new_tokens["refresh_token"] != tokens["refresh_token"]

    # Replay old refresh token -> detected & revokes family
    replay = await client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert replay.status_code == 401
    r2 = await client.post("/api/v1/auth/refresh", json={"refresh_token": new_tokens["refresh_token"]})
    assert r2.status_code == 401

    # Logout revokes access JWT server-side
    out = await client.post("/api/v1/auth/logout", headers=headers)
    assert out.status_code == 200
    me = await client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 401


@pytest.mark.asyncio
async def test_csrf_enforced_on_cookie_mutations(client: AsyncClient):
    reg = await _register(client, "csrf@example.com", "csrf-ws")
    csrf_cookie = reg.cookies.get("wa_csrf")
    assert csrf_cookie

    # Missing X-CSRF-Token on cookie-auth mutation -> 403
    bad = await client.post(
        "/api/v1/projects",
        json={"name": "Blocked Project"},
        cookies=dict(reg.cookies),
    )
    assert bad.status_code == 403
    assert bad.json()["code"] == "CSRF_VALIDATION_FAILED"

    # Matching header -> 201
    ok = await client.post(
        "/api/v1/projects",
        json={"name": "Allowed Project"},
        cookies=dict(reg.cookies),
        headers={"X-CSRF-Token": csrf_cookie},
    )
    assert ok.status_code == 201


@pytest.mark.asyncio
async def test_email_verify_password_reset_and_mfa_flow(client: AsyncClient):
    reg = await _register(client, "mfa@example.com", "mfa-ws")
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Verify email using APP_ENV=test captured mailpit-fake outbox
    verify_mail = [m for m in get_test_outbox() if m["metadata"].get("purpose") == "email_verification"][0]
    v_res = await client.post("/api/v1/auth/verify-email", json={"token": verify_mail["metadata"]["token"]})
    assert v_res.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=headers)).json()["email_verified"] is True

    # Enroll + confirm MFA
    enroll = await client.post("/api/v1/auth/mfa/enroll", headers=headers)
    assert enroll.status_code == 200
    secret = enroll.json()["secret"]
    code = pyotp.TOTP(secret).now()
    ver = await client.post("/api/v1/auth/mfa/verify", json={"code": code}, headers=headers)
    assert ver.status_code == 200
    assert len(ver.json()["recovery_codes"]) == 8

    # Login without MFA code -> 403 MFA_REQUIRED
    denied = await client.post("/api/v1/auth/login", json={"email": "mfa@example.com", "password": "SecurePass123!"})
    assert denied.status_code == 403
    assert denied.json()["code"] == "MFA_REQUIRED"

    # Login with recovery code -> 200
    rec_login = await client.post(
        "/api/v1/auth/login",
        json={
            "email": "mfa@example.com",
            "password": "SecurePass123!",
            "mfa_code": ver.json()["recovery_codes"][0],
        },
    )
    assert rec_login.status_code == 200

    # Forgot + reset password
    fp = await client.post("/api/v1/auth/forgot-password", json={"email": "mfa@example.com"})
    assert fp.status_code == 200
    reset_mail = [m for m in get_test_outbox() if m["metadata"].get("purpose") == "password_reset"][0]
    rp = await client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_mail["metadata"]["token"], "new_password": "NewSecurePassword123!"},
    )
    assert rp.status_code == 200


@pytest.mark.asyncio
async def test_def_s2_05_invitations_api_keys_rbac_and_audit_forgery(client: AsyncClient):
    owner_reg = await _register(client, "owner@example.com", "gov-ws")
    owner_headers = {"Authorization": f"Bearer {owner_reg.json()['access_token']}"}
    ws_id = (await client.get("/api/v1/auth/me", headers=owner_headers)).json()["workspace_id"]

    # Mass assignment of plan/status rejected / ignored
    patch = await client.patch(
        f"/api/v1/workspaces/{ws_id}",
        json={"name": "Renamed WS", "plan": "enterprise", "status": "suspended"},
        headers=owner_headers,
    )
    assert patch.status_code == 200
    assert patch.json()["name"] == "Renamed WS"
    assert patch.json()["plan"] == "free"
    assert patch.json()["status"] == "active"

    # Client cannot forge audit logs (POST removed -> 405)
    forge = await client.post("/api/v1/audit-logs", headers=owner_headers)
    assert forge.status_code == 405

    # DEF-S2-05 API key created via JSON body + usable via X-API-Key + revocable
    key_res = await client.post(
        f"/api/v1/workspaces/{ws_id}/api-keys",
        json={"name": "ci-bot", "scopes": ["read", "scan"], "expires_days": 30},
        headers=owner_headers,
    )
    assert key_res.status_code == 201
    api_key = key_res.json()
    assert (await client.get("/api/v1/projects", headers={"X-API-Key": api_key["secret"]})).status_code == 200
    rev = await client.delete(f"/api/v1/workspaces/{ws_id}/api-keys/{api_key['id']}", headers=owner_headers)
    assert rev.status_code == 200
    assert (await client.get("/api/v1/projects", headers={"X-API-Key": api_key["secret"]})).status_code == 401

    # DEF-S2-05 invitation accepted via JSON body + email-binding enforced
    inv = await client.post(
        f"/api/v1/workspaces/{ws_id}/invitations",
        json={"email": "admin@example.com", "role": "admin"},
        headers=owner_headers,
    )
    assert inv.status_code == 201
    inv_token = inv.json()["invite_token"]

    other = await _register(client, "other@example.com", "other-ws")
    wrong_accept = await client.post(
        "/api/v1/workspaces/invitations/accept",
        json={"token": inv_token},
        headers={"Authorization": f"Bearer {other.json()['access_token']}"},
    )
    assert wrong_accept.status_code == 403

    admin = await _register(client, "admin@example.com", "admin-ws")
    admin_headers = {"Authorization": f"Bearer {admin.json()['access_token']}"}
    accept = await client.post(
        "/api/v1/workspaces/invitations/accept",
        json={"token": inv_token},
        headers=admin_headers,
    )
    assert accept.status_code == 200

    # Admin cannot escalate self to owner
    admin_id = (await client.get("/api/v1/auth/me", headers=admin_headers)).json()["id"]
    esc = await client.patch(
        f"/api/v1/workspaces/{ws_id}/members/{admin_id}",
        json={"role": "owner"},
        headers=admin_headers,
    )
    assert esc.status_code == 403


@pytest.mark.asyncio
async def test_google_oauth_requires_state_when_configured(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "google_client_id", "fake-client-id")
    monkeypatch.setattr(settings, "google_client_secret", "fake-secret")
    monkeypatch.setattr(settings, "google_redirect_uri", "http://localhost:3000/auth/google/callback")
    monkeypatch.setattr(settings, "allowed_oauth_redirect_uris", ["http://localhost:3000/auth/google/callback"])

    # Missing state rejected by Pydantic (422)
    no_state = await client.post("/api/v1/auth/google/callback", json={"code": "abc"})
    assert no_state.status_code == 422

    # Forged state rejected (400)
    forged = await client.post("/api/v1/auth/google/callback", json={"code": "abc", "state": "x" * 32})
    assert forged.status_code == 400
