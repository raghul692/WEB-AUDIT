"""Hardening enums, optimistic locking, auth/MFA, governance, connectors, and ops tables.

Revision ID: 0002_hardening_governance_ops
Revises: 0001_baseline_spec_schema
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

revision: str = "0002_hardening_governance_ops"
down_revision: Union[str, None] = "0001_baseline_spec_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Enum fixes (PostgreSQL native ENUM additions)
    op.execute("ALTER TYPE scan_state ADD VALUE IF NOT EXISTS 'expired'")
    op.execute("ALTER TYPE workflow_status ADD VALUE IF NOT EXISTS 'accepted'")
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'evidence_source') THEN
                CREATE TYPE evidence_source AS ENUM (
                    'public_observation', 'source_review', 'runtime_authenticated', 'db_metadata'
                );
            END IF;
        END $$;
        """
    )

    # Additive columns on core tables
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE")

    op.execute("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1")
    op.execute("ALTER TABLE targets ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ")
    op.execute("ALTER TABLE targets ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMPTZ")
    op.execute("ALTER TABLE targets ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1")

    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS engine_versions_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb")
    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS stop_reason VARCHAR(120)")
    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS lease_owner VARCHAR(160)")
    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ")
    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS heartbeat_at TIMESTAMPTZ")
    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0")
    op.execute("ALTER TABLE scan_runs ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1")

    op.execute("ALTER TABLE engine_jobs ADD COLUMN IF NOT EXISTS lease_owner VARCHAR(160)")
    op.execute("ALTER TABLE engine_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ")
    op.execute("ALTER TABLE engine_jobs ADD COLUMN IF NOT EXISTS heartbeat_at TIMESTAMPTZ")

    op.execute("ALTER TABLE findings ADD COLUMN IF NOT EXISTS evidence_source evidence_source NOT NULL DEFAULT 'public_observation'")
    op.execute("ALTER TABLE findings ADD COLUMN IF NOT EXISTS git_link VARCHAR(500)")
    op.execute("ALTER TABLE findings ADD COLUMN IF NOT EXISTS accepted_risk_rationale TEXT")
    op.execute("ALTER TABLE findings ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ")
    op.execute("ALTER TABLE findings ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES users(id) ON DELETE SET NULL")
    op.execute("ALTER TABLE findings ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1")

    op.execute("ALTER TABLE finding_occurrences ADD COLUMN IF NOT EXISTS evidence_source evidence_source NOT NULL DEFAULT 'public_observation'")
    op.execute("ALTER TABLE webhook_endpoints ADD COLUMN IF NOT EXISTS encrypted_secret TEXT")

    # Integrity constraints & targeted partial/composite indexes
    op.execute(
        "ALTER TABLE reports ADD CONSTRAINT uq_report_scan_run_version UNIQUE (scan_run_id, version)"
    )
    op.execute(
        "ALTER TABLE scan_runs ADD CONSTRAINT chk_scan_coverage_pct CHECK (coverage_pct IS NULL OR (coverage_pct >= 0 AND coverage_pct <= 100))"
    )
    op.execute(
        "ALTER TABLE scan_runs ADD CONSTRAINT chk_scan_risk_score CHECK (risk_score IS NULL OR (risk_score >= 0 AND risk_score <= 100))"
    )
    op.execute(
        "ALTER TABLE evidence_artifacts ADD CONSTRAINT chk_evidence_size_nonneg CHECK (size_bytes >= 0)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_scan_runs_active ON scan_runs(workspace_id, target_id) WHERE state IN ('queued','validating','discovering','scanning','normalizing','reporting')"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_findings_unresolved ON findings(workspace_id, severity, last_seen_at) WHERE status NOT IN ('resolved','false_positive')"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending ON webhook_deliveries(next_retry_at) WHERE status = 'pending'"
    )

    # Auth & security tables
    auth_security_sql = """
        CREATE TABLE IF NOT EXISTS user_sessions (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
            family_id UUID NOT NULL DEFAULT uuid_generate_v4(),
            refresh_token_hash VARCHAR(128) NOT NULL UNIQUE,
            access_jti VARCHAR(128) NOT NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            revoked_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            last_used_at TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_user_sessions_family ON user_sessions(family_id);
        CREATE INDEX IF NOT EXISTS idx_user_sessions_jti ON user_sessions(access_jti);

        CREATE TABLE IF NOT EXISTS revoked_tokens (
            jti VARCHAR(128) PRIMARY KEY,
            user_id UUID REFERENCES users(id) ON DELETE CASCADE,
            reason VARCHAR(64) NOT NULL DEFAULT 'logout',
            expires_at TIMESTAMPTZ NOT NULL,
            revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS mfa_enrollments (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            encrypted_secret TEXT NOT NULL,
            verified BOOLEAN NOT NULL DEFAULT FALSE,
            enrolled_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            code_hash VARCHAR(128) NOT NULL UNIQUE,
            used_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token_hash VARCHAR(128) NOT NULL UNIQUE,
            expires_at TIMESTAMPTZ NOT NULL,
            used_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS email_verification_tokens (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token_hash VARCHAR(128) NOT NULL UNIQUE,
            expires_at TIMESTAMPTZ NOT NULL,
            used_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS oauth_state_nonces (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            state_hash VARCHAR(128) NOT NULL UNIQUE,
            code_verifier TEXT NOT NULL,
            redirect_uri VARCHAR(500) NOT NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            consumed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    """
    for stmt in split_sql_statements(auth_security_sql):
        op.execute(stmt)

    # Governance, vault, snapshots, connectors & ops tables
    governance_ops_sql = """
        CREATE TABLE IF NOT EXISTS secret_vault_entries (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            secret_ref VARCHAR(255) NOT NULL UNIQUE,
            purpose VARCHAR(64) NOT NULL,
            ciphertext TEXT NOT NULL,
            key_version INTEGER NOT NULL DEFAULT 1,
            revoked_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            rotated_at TIMESTAMPTZ
        );

        CREATE TABLE IF NOT EXISTS evidence_access_events (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            artifact_id UUID REFERENCES evidence_artifacts(id) ON DELETE SET NULL,
            report_id UUID REFERENCES reports(id) ON DELETE SET NULL,
            actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
            actor_label VARCHAR(120) NOT NULL DEFAULT 'workspace_member',
            action VARCHAR(64) NOT NULL,
            request_id VARCHAR(100),
            metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            user_id UUID REFERENCES users(id) ON DELETE CASCADE,
            channel VARCHAR(32) NOT NULL DEFAULT 'in_app',
            event_type VARCHAR(100) NOT NULL,
            title VARCHAR(255) NOT NULL,
            body TEXT NOT NULL DEFAULT '',
            delivery_status VARCHAR(32) NOT NULL DEFAULT 'delivered',
            read_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS legal_holds (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            reason TEXT NOT NULL,
            active BOOLEAN NOT NULL DEFAULT TRUE,
            created_by UUID REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            released_at TIMESTAMPTZ
        );

        CREATE TABLE IF NOT EXISTS deletion_requests (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
            status VARCHAR(32) NOT NULL DEFAULT 'pending',
            stages JSONB NOT NULL DEFAULT '[]'::jsonb,
            blocked_reason TEXT,
            completed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS deletion_tombstones (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id_hash VARCHAR(64) NOT NULL UNIQUE,
            purged_objects_count INTEGER NOT NULL DEFAULT 0,
            purged_secrets_count INTEGER NOT NULL DEFAULT 0,
            receipt_sha256 VARCHAR(64) NOT NULL,
            completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS report_brand_profiles (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
            agency_name VARCHAR(120) NOT NULL,
            accent_hex VARCHAR(16) NOT NULL DEFAULT '#C79056',
            footer_disclaimer TEXT,
            logo_storage_key VARCHAR(500),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS report_snapshots (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            report_id UUID NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
            scan_run_id UUID NOT NULL REFERENCES scan_runs(id) ON DELETE CASCADE,
            snapshot_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
            snapshot_sha256 VARCHAR(64) NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS test_identities (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            target_id UUID NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
            label VARCHAR(120) NOT NULL,
            role_scope VARCHAR(64) NOT NULL DEFAULT 'viewer',
            secret_ref VARCHAR(255) NOT NULL,
            seeded_object_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
            staging_reset_plan TEXT,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS cloud_configs (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            target_id UUID NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
            provider VARCHAR(50) NOT NULL DEFAULT 'iac_export',
            config_format VARCHAR(32) NOT NULL DEFAULT 'json',
            digest VARCHAR(64) NOT NULL,
            payload_sanitized JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS scan_schedules (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            target_id UUID NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
            name VARCHAR(120) NOT NULL,
            cron_expression VARCHAR(100) NOT NULL,
            timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
            mode VARCHAR(20) NOT NULL DEFAULT 'public',
            profile_name VARCHAR(100) NOT NULL DEFAULT 'public-standard',
            blackout_windows JSONB NOT NULL DEFAULT '[]'::jsonb,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            last_run_at TIMESTAMPTZ,
            next_run_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS ci_gate_policies (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
            name VARCHAR(120) NOT NULL,
            max_critical INTEGER NOT NULL DEFAULT 0,
            max_high INTEGER NOT NULL DEFAULT 0,
            min_coverage_pct INTEGER NOT NULL DEFAULT 80,
            block_on_incomplete BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS circuit_breakers (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            scope_type VARCHAR(32) NOT NULL,
            scope_key VARCHAR(255) NOT NULL DEFAULT '*',
            state VARCHAR(20) NOT NULL DEFAULT 'closed',
            reason TEXT,
            updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS dlq_entries (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            workspace_id UUID,
            queue_name VARCHAR(64) NOT NULL,
            task_name VARCHAR(160) NOT NULL,
            payload_sanitized JSONB NOT NULL DEFAULT '{}'::jsonb,
            error TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 1,
            replayed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS abuse_reports (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            domain VARCHAR(255) NOT NULL,
            workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL,
            reporter_email VARCHAR(255),
            reason TEXT NOT NULL,
            status VARCHAR(32) NOT NULL DEFAULT 'open',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS domain_blocklist (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            domain_pattern VARCHAR(255) NOT NULL UNIQUE,
            reason TEXT NOT NULL,
            created_by UUID REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS rule_packs (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            engine VARCHAR(64) NOT NULL,
            version VARCHAR(32) NOT NULL,
            digest VARCHAR(128) NOT NULL,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            notes TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS formula_versions (
            id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
            version VARCHAR(32) NOT NULL UNIQUE,
            weights JSONB NOT NULL DEFAULT '{}'::jsonb,
            normalization_b JSONB NOT NULL DEFAULT '{}'::jsonb,
            is_default BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    """
    for stmt in split_sql_statements(governance_ops_sql):
        op.execute(stmt)


def downgrade() -> None:
    new_tables = [
        "formula_versions",
        "rule_packs",
        "domain_blocklist",
        "abuse_reports",
        "dlq_entries",
        "circuit_breakers",
        "ci_gate_policies",
        "scan_schedules",
        "cloud_configs",
        "test_identities",
        "report_snapshots",
        "report_brand_profiles",
        "deletion_tombstones",
        "deletion_requests",
        "legal_holds",
        "notifications",
        "evidence_access_events",
        "secret_vault_entries",
        "oauth_state_nonces",
        "email_verification_tokens",
        "password_reset_tokens",
        "mfa_recovery_codes",
        "mfa_enrollments",
        "revoked_tokens",
        "user_sessions",
    ]
    for tbl in new_tables:
        op.execute(f"DROP TABLE IF EXISTS {tbl} CASCADE")

    op.execute("DROP INDEX IF EXISTS idx_scan_runs_active")
    op.execute("DROP INDEX IF EXISTS idx_findings_unresolved")
    op.execute("DROP INDEX IF EXISTS idx_webhook_deliveries_pending")
    op.execute("ALTER TABLE reports DROP CONSTRAINT IF EXISTS uq_report_scan_run_version")
    op.execute("ALTER TABLE scan_runs DROP CONSTRAINT IF EXISTS chk_scan_coverage_pct")
    op.execute("ALTER TABLE scan_runs DROP CONSTRAINT IF EXISTS chk_scan_risk_score")
    op.execute("ALTER TABLE evidence_artifacts DROP CONSTRAINT IF EXISTS chk_evidence_size_nonneg")
    op.execute("ALTER TABLE findings DROP COLUMN IF EXISTS evidence_source")
    op.execute("ALTER TABLE finding_occurrences DROP COLUMN IF EXISTS evidence_source")
    op.execute("DROP TYPE IF EXISTS evidence_source")
