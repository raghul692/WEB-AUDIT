"""Least-privilege DB roles, FORCE ROW LEVEL SECURITY, and append-only audit policies.

Revision ID: 0003_roles_and_forced_rls
Revises: 0002_hardening_governance_ops
Create Date: 2026-12-21
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0003_roles_and_forced_rls"
down_revision: Union[str, None] = "0002_hardening_governance_ops"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TENANT_TABLES = (
    "workspaces",
    "workspace_memberships",
    "projects",
    "targets",
    "ownership_challenges",
    "scope_rules",
    "scope_snapshots",
    "scan_profiles",
    "scan_runs",
    "engine_jobs",
    "findings",
    "finding_occurrences",
    "evidence_artifacts",
    "reports",
    "audit_logs",
    "workspace_invitations",
    "workspace_api_keys",
    "target_domains",
    "scan_events",
    "scan_assets",
    "network_observations",
    "finding_status_history",
    "finding_comments",
    "report_share_links",
    "integrations",
    "integration_credentials",
    "repository_links",
    "api_specifications",
    "database_connections",
    "webhook_endpoints",
    "webhook_deliveries",
    "usage_records",
    "secret_vault_entries",
    "evidence_access_events",
    "notifications",
    "legal_holds",
    "deletion_requests",
    "report_brand_profiles",
    "report_snapshots",
    "test_identities",
    "cloud_configs",
    "scan_schedules",
    "ci_gate_policies",
)

_NEW_WORKSPACE_SCOPED_TABLES = (
    "secret_vault_entries",
    "evidence_access_events",
    "notifications",
    "legal_holds",
    "deletion_requests",
    "report_brand_profiles",
    "report_snapshots",
    "test_identities",
    "cloud_configs",
    "scan_schedules",
    "ci_gate_policies",
)

_APPEND_ONLY_TABLES = (
    "audit_logs",
    "finding_status_history",
    "evidence_access_events",
    "usage_records",
)


def upgrade() -> None:
    # Create least-privilege non-owner roles (passwords injected separately by infra/secrets manager)
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN
                CREATE ROLE app_api NOLOGIN NOBYPASSRLS;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_worker') THEN
                CREATE ROLE app_worker NOLOGIN NOBYPASSRLS;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_readonly') THEN
                CREATE ROLE app_readonly NOLOGIN NOBYPASSRLS;
            END IF;
        END $$;
        """
    )

    for tbl in _NEW_WORKSPACE_SCOPED_TABLES:
        op.execute(f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY {tbl}_tenant_isolation ON {tbl}
                FOR ALL
                USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
                WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
            """
        )

    # Enforce RLS even for table owners
    for tbl in _TENANT_TABLES:
        op.execute(f"ALTER TABLE {tbl} FORCE ROW LEVEL SECURITY")

    # Replace FOR ALL on append-only tables with SELECT + INSERT only (blocks UPDATE/DELETE)
    op.execute("REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE users FROM app_api")
    op.execute("REVOKE SELECT ON TABLE users FROM app_readonly")
    for tbl in _APPEND_ONLY_TABLES:
        op.execute(f"DROP POLICY IF EXISTS {tbl[:-1]}_tenant_isolation ON {tbl}")
        op.execute(f"DROP POLICY IF EXISTS {tbl}_tenant_isolation ON {tbl}")
        op.execute(f"DROP POLICY IF EXISTS usage_record_tenant ON {tbl}")
        op.execute(f"DROP POLICY IF EXISTS finding_status_history_tenant ON {tbl}")
        op.execute(
            f"""
            CREATE POLICY {tbl}_append_select ON {tbl}
                FOR SELECT
                USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
            """
        )
        op.execute(
            f"""
            CREATE POLICY {tbl}_append_insert ON {tbl}
                FOR INSERT
                WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
            """
        )

    # Explicit least-privilege table grants
    op.execute("GRANT USAGE ON SCHEMA public TO app_api, app_worker, app_readonly")
    for tbl in _TENANT_TABLES:
        if tbl in _APPEND_ONLY_TABLES:
            op.execute(f"GRANT SELECT, INSERT ON TABLE {tbl} TO app_api, app_worker")
        else:
            op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE {tbl} TO app_api, app_worker")
        op.execute(f"GRANT SELECT ON TABLE {tbl} TO app_readonly")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users TO app_api")
    op.execute("GRANT SELECT ON TABLE users TO app_readonly")
    op.execute("GRANT SELECT, INSERT ON TABLE deletion_tombstones TO app_api")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE user_sessions, revoked_tokens, mfa_enrollments, mfa_recovery_codes, password_reset_tokens, email_verification_tokens, oauth_state_nonces TO app_api")
    op.execute("GRANT SELECT, INSERT, UPDATE ON TABLE circuit_breakers, dlq_entries, abuse_reports, domain_blocklist, rule_packs, formula_versions TO app_api, app_worker")


def downgrade() -> None:
    op.execute("REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE users FROM app_api")
    op.execute("REVOKE SELECT ON TABLE users FROM app_readonly")
    for tbl in _APPEND_ONLY_TABLES:
        op.execute(f"DROP POLICY IF EXISTS {tbl}_append_select ON {tbl}")
        op.execute(f"DROP POLICY IF EXISTS {tbl}_append_insert ON {tbl}")
        op.execute(
            f"""
            CREATE POLICY {tbl}_tenant_isolation ON {tbl}
                FOR ALL
                USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
                WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
            """
        )

    for tbl in _TENANT_TABLES:
        op.execute(f"ALTER TABLE {tbl} NO FORCE ROW LEVEL SECURITY")

    for tbl in _NEW_WORKSPACE_SCOPED_TABLES:
        op.execute(f"DROP POLICY IF EXISTS {tbl}_tenant_isolation ON {tbl}")
        op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")
