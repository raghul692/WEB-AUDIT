"""Baseline spec schema loaded from database/migrations/001..003 SQL.

Revision ID: 0001_baseline_spec_schema
Revises:
Create Date: 2026-12-21
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Sequence, Union

from alembic import op

_ALEMBIC_DIR = Path(__file__).resolve().parents[1]
if str(_ALEMBIC_DIR) not in sys.path:
    sys.path.insert(0, str(_ALEMBIC_DIR))

from sql_splitter import split_sql_statements  # noqa: E402

revision: str = "0001_baseline_spec_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations"
_BASELINE_SQL_FILES = (
    "001_initial_schema.sql",
    "002_scope_snapshots.sql",
    "003_complete_spec_schema.sql",
)


def upgrade() -> None:
    for filename in _BASELINE_SQL_FILES:
        sql_text = (_MIGRATIONS_DIR / filename).read_text(encoding="utf-8")
        for stmt in split_sql_statements(sql_text):
            op.execute(stmt)


def downgrade() -> None:
    tables = [
        "usage_records",
        "webhook_deliveries",
        "webhook_endpoints",
        "database_connections",
        "api_specifications",
        "repository_links",
        "integration_credentials",
        "integrations",
        "report_share_links",
        "finding_comments",
        "finding_status_history",
        "network_observations",
        "scan_assets",
        "scan_events",
        "target_domains",
        "workspace_api_keys",
        "workspace_invitations",
        "scope_snapshots",
        "audit_logs",
        "reports",
        "evidence_artifacts",
        "finding_occurrences",
        "findings",
        "engine_jobs",
        "scan_runs",
        "scan_profiles",
        "scope_rules",
        "ownership_challenges",
        "targets",
        "projects",
        "workspace_memberships",
        "workspaces",
        "users",
    ]
    for tbl in tables:
        op.execute(f"DROP TABLE IF EXISTS {tbl} CASCADE")

    enums = [
        "artifact_content_type",
        "challenge_type",
        "workflow_status",
        "verification_status",
        "confidence_level",
        "severity_level",
        "check_state",
        "job_state",
        "scan_state",
        "scan_mode",
        "rbac_role",
    ]
    for enum_name in enums:
        op.execute(f"DROP TYPE IF EXISTS {enum_name} CASCADE")
