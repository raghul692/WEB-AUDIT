"""Strict Pydantic v2 application settings with production safety validation."""

from __future__ import annotations

import os
from typing import List, Optional

from urllib.parse import urlparse

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings

_INSECURE_DEFAULT_SECRETS = {
    "",
    "change-me-in-production-min-32-chars",
    "change-me",
    "secret",
    "dev-secret",
}
_INSECURE_STORAGE_KEYS = {"minioadmin", "local-placeholder", ""}


_ALLOWED_JWT_ALGS = {"HS256", "HS384", "HS512"}
_DISALLOWED_SMTP_HOSTS = {"", "localhost", "127.0.0.1", "mailpit"}
_DISALLOWED_DB_PATTERNS = ("website_audit:website_audit@", "postgres:website_audit@", "postgres:postgres@")


def _has_local_host(url: str) -> bool:
    parsed = urlparse((url or "").strip())
    host = (parsed.hostname or "").lower()
    return host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".local")


class Settings(BaseSettings):
    # Application
    app_name: str = "website-audit"
    app_env: str = "development"
    app_debug: bool = False
    sql_echo: bool = False
    log_level: str = "info"

    # Server URLs
    api_url: str = "http://localhost:8000"
    web_url: str = "http://localhost:3000"
    frontend_url: str = "http://localhost:3000"

    # Database
    database_url: str = "postgresql+asyncpg://website_audit:website_audit@localhost:5432/website_audit"

    # Redis / Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/0"
    distributed_engine_workers: bool = False

    # Security / Auth / Encryption
    secret_key: str = "dev-only-insecure-secret-key-min-32-chars-replace-in-prod"
    encryption_key: str = Field(
        default="dev-only-fernet-seed-replace-with-shared-env-in-prod-32b",
        validation_alias=AliasChoices("ENCRYPTION_KEY", "SECRET_ENCRYPTION_KEY"),
    )
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    bcrypt_rounds: int = 12
    jwt_algorithm: str = "HS256"
    cookie_domain: Optional[str] = None
    cookie_secure: bool = False
    cookie_same_site: str = "lax"
    csrf_cookie_name: str = "wa_csrf"
    csrf_header_name: str = "X-CSRF-Token"
    csrf_enabled: bool = True

    # Google OAuth2
    google_client_id: Optional[str] = None
    google_client_secret: Optional[str] = None
    google_redirect_uri: str = "http://localhost:3000/auth/google/callback"
    allowed_oauth_redirect_uris: List[str] = Field(
        default_factory=lambda: ["http://localhost:3000/auth/google/callback"]
    )

    # Scan Configuration (Safe defaults per WA-MASTER-SPEC-001)
    scan_public_enabled: bool = True
    scan_deep_enabled: bool = False
    active_security_tests_enabled: bool = False
    scan_max_pages: int = 100
    scan_max_depth: int = 4
    scan_max_requests: int = 500
    scan_max_redirects: int = 5
    scan_max_response_size_mb: int = 5
    scan_wall_clock_timeout_minutes: int = 15
    scan_per_host_concurrency: int = 2
    scan_user_agent: str = "WebsiteAudit/1.1 (+https://example.com/bot)"
    max_active_scans_per_workspace: int = 5
    max_global_queue_depth: int = 200

    # AI / LLM (Provider-agnostic, disabled by default)
    ai_enabled: bool = False
    ai_provider: str = "openai"
    ai_api_key: Optional[str] = None
    ai_base_url: str = "https://api.openai.com/v1"
    ai_model: str = "gpt-4o-mini"
    ai_temperature: float = 0.1
    ai_max_tokens: int = 2000
    ai_send_source_snippets: bool = False

    # Object Storage (supports both STORAGE_* and OBJECT_STORAGE_* env vars)
    storage_provider: str = "local"
    storage_bucket: str = Field(
        default="website-audit-evidence",
        validation_alias=AliasChoices("OBJECT_STORAGE_BUCKET", "STORAGE_BUCKET"),
    )
    storage_endpoint: str = Field(
        default="http://localhost:9000",
        validation_alias=AliasChoices("OBJECT_STORAGE_ENDPOINT", "STORAGE_ENDPOINT"),
    )
    storage_access_key: str = Field(
        default="minioadmin",
        validation_alias=AliasChoices("OBJECT_STORAGE_ACCESS_KEY", "STORAGE_ACCESS_KEY"),
    )
    storage_secret_key: str = Field(
        default="minioadmin",
        validation_alias=AliasChoices("OBJECT_STORAGE_SECRET_KEY", "STORAGE_SECRET_KEY"),
    )
    storage_region: str = "us-east-1"
    storage_use_ssl: bool = False
    local_artifact_dir: str = "/tmp/website-audit-artifacts"

    # Email (Mailpit locally)
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: str = "noreply@localhost"
    smtp_use_tls: bool = False

    # Billing Adapter
    billing_provider: str = "stub"

    # Observability
    otel_exporter_otlp_endpoint: Optional[str] = None
    metrics_enabled: bool = True

    # Feature Flags
    feature_deep_audit: bool = False
    feature_ai_remediation: bool = False
    feature_git_connectors: bool = False
    feature_pdf_reporting: bool = True

    # CORS (explicit origins only)
    cors_origins: List[str] = Field(default_factory=lambda: ["http://localhost:3000"])

    @model_validator(mode="after")
    def _validate_production_security(self) -> "Settings":
        env = self.app_env.strip().lower()
        if env != "production":
            return self
        errors: list[str] = []
        if self.secret_key in _INSECURE_DEFAULT_SECRETS or len(self.secret_key) < 32:
            errors.append("SECRET_KEY must be set to a random >=32 character value in production.")
        if self.encryption_key.startswith("dev-only-") or len(self.encryption_key) < 32:
            errors.append("ENCRYPTION_KEY must be set to a shared >=32 character secret in production.")
        if self.jwt_algorithm.strip() not in _ALLOWED_JWT_ALGS:
            errors.append("JWT_ALGORITHM must be an explicit HMAC algorithm (HS256/HS384/HS512) in production.")
        if self.app_debug:
            errors.append("APP_DEBUG must be false in production.")
        if not self.cookie_secure:
            errors.append("COOKIE_SECURE must be true in production.")
        if self.storage_provider.strip().lower() != "s3":
            errors.append("STORAGE_PROVIDER must be 's3' in production (local /tmp storage is prohibited).")
        if (
            self.storage_access_key in _INSECURE_STORAGE_KEYS
            or self.storage_secret_key in _INSECURE_STORAGE_KEYS
            or not self.storage_bucket.strip()
        ):
            errors.append("Production S3 credentials and bucket must not use default placeholders.")
        if "*" in self.cors_origins or any(_has_local_host(o) for o in self.cors_origins):
            errors.append("CORS_ORIGINS must contain explicit HTTPS production origins without '*' or localhost.")
        if _has_local_host(self.web_url) or _has_local_host(self.frontend_url):
            errors.append("WEB_URL and FRONTEND_URL must not point to localhost in production.")
        if self.smtp_host.strip().lower() in _DISALLOWED_SMTP_HOSTS:
            errors.append("SMTP_HOST must be a real production mail relay (not localhost/mailpit).")
        if "example.com" in self.scan_user_agent.lower():
            errors.append("SCAN_USER_AGENT must identify your real production domain instead of example.com.")
        if any(pat in self.database_url for pat in _DISALLOWED_DB_PATTERNS):
            errors.append("DATABASE_URL must use a dedicated non-superuser role and non-default password.")
        if errors:
            raise ValueError("Production security validation failed: " + " ".join(errors))
        return self

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": False,
        "extra": "ignore",
    }


def load_settings() -> Settings:
    """Instantiate validated Settings (honors APP_ENV for test/prod overrides)."""
    if os.environ.get("APP_ENV", "").strip().lower() == "test":
        return Settings(_env_file=None)  # type: ignore[call-arg]
    return Settings()


settings = load_settings()
