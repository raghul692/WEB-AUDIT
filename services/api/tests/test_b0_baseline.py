"""Batch B0 baseline tests: settings, logging redaction, error envelope, health probes."""

from __future__ import annotations

import json
import logging

import pytest
from httpx import AsyncClient

from app.core.config import Settings
from app.core.logging import JsonLogFormatter, redact_mapping, redact_text


def test_production_settings_rejects_insecure_defaults():
    with pytest.raises(ValueError, match="Production security validation failed"):
        Settings(app_env="production", _env_file=None)  # type: ignore[call-arg]

    # Local storage, localhost origins, mailpit SMTP, example.com UA, and alg=none must be rejected
    with pytest.raises(ValueError, match="STORAGE_PROVIDER"):
        Settings(
            app_env="production",
            app_debug=False,
            cookie_secure=True,
            secret_key="x" * 40,
            encryption_key="y" * 40,
            storage_provider="local",
            cors_origins=["https://audit.yourdomain.com"],
            web_url="https://audit.yourdomain.com",
            frontend_url="https://audit.yourdomain.com",
            smtp_host="smtp.resend.com",
            scan_user_agent="WebsiteAudit/1.1 (+https://audit.yourdomain.com)",
            database_url="postgresql+asyncpg://app_api_user:strongpass@postgres:5432/website_audit",
            _env_file=None,  # type: ignore[call-arg]
        )


def test_production_settings_accepts_hardened_config():
    cfg = Settings(
        app_env="production",
        app_debug=False,
        cookie_secure=True,
        secret_key="x" * 40,
        encryption_key="y" * 40,
        storage_provider="s3",
        storage_access_key="prod-access-key",
        storage_secret_key="prod-secret-key",
        storage_bucket="website-audit-prod",
        cors_origins=["https://audit.yourdomain.com"],
        web_url="https://audit.yourdomain.com",
        frontend_url="https://audit.yourdomain.com",
        smtp_host="smtp.resend.com",
        smtp_use_tls=True,
        scan_user_agent="WebsiteAudit/1.1 (+https://audit.yourdomain.com)",
        database_url="postgresql+asyncpg://app_api_user:strongpass@postgres:5432/website_audit",
        _env_file=None,  # type: ignore[call-arg]
    )
    assert cfg.scan_deep_enabled is False
    assert cfg.active_security_tests_enabled is False
    assert cfg.ai_enabled is False


def test_storage_env_aliases_and_orchestrator_extra_ignore(monkeypatch):
    monkeypatch.setenv("OBJECT_STORAGE_BUCKET", "custom-bucket")
    monkeypatch.setenv("ENCRYPTION_KEY", "shared-secret-key-for-control-plane-32b")
    cfg = Settings(_env_file=None)  # type: ignore[call-arg]
    assert cfg.storage_bucket == "custom-bucket"
    assert cfg.encryption_key == "shared-secret-key-for-control-plane-32b"

    from services.orchestrator.app.core import OrchestratorSettings

    orch_cfg = OrchestratorSettings(_env_file=None)  # type: ignore[call-arg]
    assert orch_cfg.storage_bucket == "custom-bucket"
    assert orch_cfg.encryption_key == cfg.encryption_key


def test_secret_redaction_in_json_logs():
    raw = "Authorization: Bearer supersecret.jwt.token password=mysecret postgresql://admin:pw@db:5432/app ghp_1234567890123456789012345"
    redacted = redact_text(raw)
    assert "supersecret" not in redacted
    assert "mysecret" not in redacted
    assert ":pw@" not in redacted
    assert "ghp_" not in redacted

    mapped = redact_mapping({"password": "abc", "nested": {"api_key": "xyz"}, "safe": "ok"})
    assert mapped["password"] == "[REDACTED]"
    assert mapped["nested"]["api_key"] == "[REDACTED]"
    assert mapped["safe"] == "ok"

    formatter = JsonLogFormatter()
    rec = logging.LogRecord("test", logging.INFO, __file__, 1, "Bearer abcdef123456", (), None)
    parsed = json.loads(formatter.format(rec))
    assert "abcdef123456" not in parsed["message"]


@pytest.mark.asyncio
async def test_healthz_and_readyz_and_error_envelope(client: AsyncClient):
    live = await client.get("/healthz")
    assert live.status_code == 200
    assert live.json()["status"] == "alive"
    assert live.headers.get("X-Request-ID")
    assert live.headers.get("X-Content-Type-Options") == "nosniff"

    missing = await client.get("/api/v1/does-not-exist")
    assert missing.status_code == 404
    body = missing.json()
    assert body["code"] == "NOT_FOUND"
    assert "request_id" in body
    assert "Traceback" not in json.dumps(body)
