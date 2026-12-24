"""Validated Orchestrator settings (supports shared root .env safely)."""

from __future__ import annotations

from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings

_INSECURE_STORAGE_KEYS = {"minioadmin", "local-placeholder", ""}


class OrchestratorSettings(BaseSettings):
    app_env: str = "development"
    log_level: str = "info"

    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/0"
    database_url: str = "postgresql+asyncpg://website_audit:website_audit@localhost:5432/website_audit"

    encryption_key: str = Field(
        default="dev-only-fernet-seed-replace-with-shared-env-in-prod-32b",
        validation_alias=AliasChoices("ENCRYPTION_KEY", "SECRET_ENCRYPTION_KEY"),
    )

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

    scan_deep_enabled: bool = False
    active_security_tests_enabled: bool = False
    distributed_engine_workers: bool = False
    egress_proxy_url: str = ""
    lease_ttl_seconds: int = 180
    max_scan_retries: int = 2

    @model_validator(mode="after")
    def _validate_production_security(self) -> "OrchestratorSettings":
        if self.app_env.strip().lower() != "production":
            return self
        errors: list[str] = []
        if self.encryption_key.startswith("dev-only-") or len(self.encryption_key) < 32:
            errors.append("ENCRYPTION_KEY must be set to a shared >=32 character secret in production.")
        if self.storage_provider.strip().lower() != "s3":
            errors.append("STORAGE_PROVIDER must be 's3' in production.")
        if self.storage_access_key in _INSECURE_STORAGE_KEYS or self.storage_secret_key in _INSECURE_STORAGE_KEYS:
            errors.append("Production S3 credentials must not use default placeholders.")
        if errors:
            raise ValueError("Orchestrator production validation failed: " + " ".join(errors))
        return self

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": False,
        "extra": "ignore",
    }


settings = OrchestratorSettings()
