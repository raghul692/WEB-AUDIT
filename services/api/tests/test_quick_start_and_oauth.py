"""Tests for 1-Click Quick-Start Scan and Google OAuth2 Endpoints."""

from unittest.mock import AsyncMock, MagicMock, patch
import pytest
from httpx import AsyncClient

from app.core.config import settings


class TestQuickStartScan:
    @pytest.mark.asyncio
    async def test_quick_start_creates_project_target_and_scan(self, client: AsyncClient, auth_headers):
        res = await client.post(
            "/api/v1/scans/quick-start",
            json={"url": "example.com", "mode": "public", "confirmation": {"authorized": True}},
            headers={**auth_headers, "Idempotency-Key": "qs-1"},
        )
        assert res.status_code == 202, res.text
        data = res.json()
        assert data["scan_id"]
        assert data["project_id"]
        assert data["target_id"]
        assert data["status_url"] == f"/api/v1/scans/{data['scan_id']}"

        # Replay returns identical scan_id
        replay = await client.post(
            "/api/v1/scans/quick-start",
            json={"url": "example.com", "mode": "public", "confirmation": {"authorized": True}},
            headers={**auth_headers, "Idempotency-Key": "qs-1"},
        )
        assert replay.status_code == 202
        assert replay.json()["scan_id"] == data["scan_id"]

    @pytest.mark.asyncio
    async def test_quick_start_deep_mode_requires_verification(self, client: AsyncClient, auth_headers):
        res = await client.post(
            "/api/v1/scans/quick-start",
            json={"url": "https://example.com", "mode": "deep", "confirmation": {"authorized": True}},
            headers=auth_headers,
        )
        assert res.status_code == 403


class TestGoogleOAuth:
    @pytest.mark.asyncio
    async def test_google_url_returns_501_when_unconfigured(self, client: AsyncClient, monkeypatch):
        monkeypatch.setattr(settings, "google_client_id", None)
        monkeypatch.setattr(settings, "google_client_secret", None)
        res = await client.get("/api/v1/auth/google/url")
        assert res.status_code == 501
        assert res.json()["code"] == "GOOGLE_OAUTH_NOT_CONFIGURED"

    @pytest.mark.asyncio
    async def test_google_url_and_callback_provisions_user(self, client: AsyncClient, monkeypatch):
        monkeypatch.setattr(settings, "google_client_id", "test-client-id")
        monkeypatch.setattr(settings, "google_client_secret", "test-client-secret")

        url_res = await client.get("/api/v1/auth/google/url")
        assert url_res.status_code == 200
        body = url_res.json()
        assert "accounts.google.com/o/oauth2/v2/auth" in body["url"]
        state = body["state"]

        token_resp = MagicMock(status_code=200)
        token_resp.json.return_value = {"access_token": "goog-access-xyz"}
        user_resp = MagicMock(status_code=200)
        user_resp.json.return_value = {
            "email": "oauth-user@example.com",
            "email_verified": True,
            "name": "OAuth Tester",
        }

        mock_client = AsyncMock()
        mock_client.__aenter__.return_value = mock_client
        mock_client.post.return_value = token_resp
        mock_client.get.return_value = user_resp

        with patch("app.api.v1.auth.httpx.AsyncClient", return_value=mock_client):
            cb_res = await client.post(
                "/api/v1/auth/google/callback",
                json={"code": "auth-code-123", "state": state},
            )
        assert cb_res.status_code == 200, cb_res.text
        cb_json = cb_res.json()
        assert cb_json["access_token"]
        assert cb_json["user"]["email"] == "oauth-user@example.com"
        assert cb_json["workspace"]["id"]
