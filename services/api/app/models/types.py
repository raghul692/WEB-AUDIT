"""Cross-dialect SQLAlchemy column types for PostgreSQL and SQLite test parity."""

from __future__ import annotations

from sqlalchemy import JSON, String, Uuid
from sqlalchemy.dialects.postgresql import ENUM as PG_ENUM, JSONB

UUIDType = Uuid(as_uuid=True)
JSONType = JSON().with_variant(JSONB(), "postgresql")


def pg_enum(name: str, *values: str, length: int = 50):
    """Dialect-aware ENUM column: native PostgreSQL ENUM on Postgres, VARCHAR on SQLite."""
    return String(length).with_variant(
        PG_ENUM(*values, name=name, create_type=False),
        "postgresql",
    )


RBAC_ROLE_ENUM = pg_enum("rbac_role", "owner", "admin", "analyst", "developer", "viewer", length=50)
CHALLENGE_TYPE_ENUM = pg_enum("challenge_type", "dns_txt", "http_file", length=20)
SCAN_MODE_ENUM = pg_enum("scan_mode", "public", "deep", length=20)
SCAN_STATE_ENUM = pg_enum(
    "scan_state",
    "queued",
    "validating",
    "discovering",
    "scanning",
    "normalizing",
    "reporting",
    "completed",
    "completed_with_warnings",
    "failed",
    "cancelled",
    "expired",
    "rejected",
    length=30,
)
JOB_STATE_ENUM = pg_enum(
    "job_state",
    "queued",
    "running",
    "completed",
    "failed",
    "cancelled",
    "skipped",
    "not_applicable",
    "not_tested",
    length=20,
)
SEVERITY_LEVEL_ENUM = pg_enum(
    "severity_level",
    "critical",
    "high",
    "medium",
    "low",
    "informational",
    length=20,
)
CONFIDENCE_LEVEL_ENUM = pg_enum("confidence_level", "low", "medium", "high", length=20)
VERIFICATION_STATUS_ENUM = pg_enum(
    "verification_status",
    "confirmed",
    "likely",
    "potential",
    "not_reproducible",
    "not_tested",
    "not_applicable",
    length=30,
)
WORKFLOW_STATUS_ENUM = pg_enum(
    "workflow_status",
    "new",
    "triaged",
    "accepted",
    "in_progress",
    "fixed_pending_verification",
    "resolved",
    "accepted_risk",
    "false_positive",
    "reopened",
    length=40,
)
ARTIFACT_CONTENT_TYPE_ENUM = pg_enum(
    "artifact_content_type",
    "text/plain",
    "text/html",
    "application/json",
    "image/png",
    "image/jpeg",
    "application/pdf",
    length=50,
)
EVIDENCE_SOURCE_ENUM = pg_enum(
    "evidence_source",
    "public_observation",
    "source_review",
    "runtime_authenticated",
    "db_metadata",
    length=40,
)
