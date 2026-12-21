"""Batch B3 tests: SSRF validator, canonicalizer exclusions-win, DEF-S1-02 secret ref, revocation."""

from __future__ import annotations

import pytest
from httpx import AsyncClient

import importlib.util
from pathlib import Path

from app.core.config import settings
from app.utils.canonicalization import canonicalize_url, evaluate_scope
from workers.base.egress_validator import SSRFError, SSRFSafeHttpClient, validate_url

_FIXTURE_PATH = Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "target_site" / "server.py"
_spec = importlib.util.spec_from_file_location("fixture_target_server", _FIXTURE_PATH)
assert _spec and _spec.loader
_fixture_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_fixture_mod)
start_fixture_server = _fixture_mod.start_fixture_server


def test_canonicalizer_rejects_creds_and_wildcards_safe():
    with pytest.raises(ValueError, match="credentials"):
        canonicalize_url("https://admin:pw@example.com/path")

    rules = [
        {"pattern": "https://example.com/*", "is_include": True},
        {"pattern": "/admin/*", "is_include": False},
    ]
    assert evaluate_scope("https://example.com/about", rules) is True
    assert evaluate_scope("https://example.com/admin/secret", rules) is False
    assert evaluate_scope("https://evil.com/example.com", rules) is False


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://127.0.0.1/",
        "http://10.0.0.1/",
        "http://172.16.0.5/",
        "http://192.168.1.1/",
        "http://0.0.0.0/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "http://[fc00::1]/",
        "http://[fe80::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://user:pass@example.com/",
        "file:///etc/passwd",
        "http://example.com:6379/",
        "http://metadata.google.internal/",
    ],
)
def test_ssrf_blocks_prohibited_destinations(bad_url: str):
    with pytest.raises(SSRFError):
        validate_url(bad_url, resolve_external=False)


def test_allow_local_hosts_forbidden_in_production(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    with pytest.raises(SSRFError, match="forbidden"):
        SSRFSafeHttpClient(allow_local_hosts={"127.0.0.1"})


@pytest.mark.asyncio
async def test_redirect_to_metadata_and_oversized_response_blocked():
    server, base_url = start_fixture_server()
    try:
        async with SSRFSafeHttpClient(
            max_redirects=3,
            max_response_size_mb=5,
            allowed_ports={server.server_address[1]},
            allow_local_hosts={"127.0.0.1"},
        ) as client:
            with pytest.raises(SSRFError):
                await client.get(f"{base_url}/redirect-private")
            with pytest.raises(SSRFError, match="redirects"):
                await client.get(f"{base_url}/redirect-loop")
            with pytest.raises(SSRFError, match="large|cap"):
                await client.get(f"{base_url}/oversized")
    finally:
        server.shutdown()


@pytest.mark.asyncio
async def test_def_s1_02_persisted_without_plaintext_secret_and_revocation(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "test")
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "b3@example.com",
            "password": "SecurePass123!",
            "workspace_name": "B3 WS",
            "workspace_slug": "b3-ws",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    proj = (await client.post("/api/v1/projects", json={"name": "P1"}, headers=headers)).json()
    target = (
        await client.post(
            f"/api/v1/projects/{proj['id']}/targets",
            json={"url": "https://fixture.example.com"},
            headers=headers,
        )
    ).json()

    # DEF-S1-02: launch scan with excludedPaths, rateLimit, auth header secret value
    scan_res = await client.post(
        f"/api/v1/targets/{target['id']}/scans",
        json={
            "mode": "public",
            "profile_name": "public-shallow",
            "exclude_paths": ["/admin/*", "/logout"],
            "rate_limit_rps": 15,
            "include_auth_header": True,
            "auth_header_name": "X-Audit-ReadOnly",
            "auth_header_value": "SUPER_SECRET_CANARY_999",
            "confirmation": {"authorized": True},
        },
        headers=headers,
    )
    assert scan_res.status_code == 202, scan_res.text
    snap = scan_res.json()["profile_snapshot"]
    assert snap["exclude_paths"] == ["/admin/*", "/logout"]
    assert snap["rate_limit_rps"] == 15
    assert snap["max_depth"] == 3
    assert snap["auth_header_name"] == "X-Audit-ReadOnly"
    assert snap["auth_header_secret_ref"].startswith("secret://scan_auth_header/")
    assert "SUPER_SECRET_CANARY_999" not in scan_res.text

    # Public API forbids live_check=false bypass
    ch = await client.post(
        f"/api/v1/targets/{target['id']}/verification-challenges",
        json={"challenge_type": "dns_txt"},
        headers=headers,
    )
    assert ch.status_code == 201
    bad_ver = await client.post(
        f"/api/v1/targets/{target['id']}/verification",
        json={"token": ch.json()["token"], "challenge_type": "dns_txt"},
        headers=headers,
    )
    assert bad_ver.status_code == 400

    # Revoke endpoint exists and returns structured scope_revoked response
    rev = await client.delete(f"/api/v1/targets/{target['id']}/verification", headers=headers)
    assert rev.status_code == 200
    assert rev.json()["stop_reason"] == "scope_revoked"
    assert rev.json()["verified"] is False
