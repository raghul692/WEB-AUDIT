"""Hardened SECURITY DEFINER RLS lookup helpers for non-owner runtime roles.

Revision ID: 0004_rls_lookup_helpers
Revises: 0003_roles_and_forced_rls
Create Date: 2026-12-24
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op

revision: str = "0004_rls_lookup_helpers"
down_revision: Union[str, None] = "0003_roles_and_forced_rls"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_FUNCTIONS_SQL = """
CREATE OR REPLACE FUNCTION public.rls_workspace_slug_exists(p_slug TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.workspaces
        WHERE slug = p_slug
    );
$$;

CREATE OR REPLACE FUNCTION public.rls_resolve_api_key_workspace(p_key_hash TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT workspace_id
    FROM public.workspace_api_keys
    WHERE hashed_secret = p_key_hash
      AND revoked_at IS NULL
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.rls_resolve_invitation_workspace(p_token_hash TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT workspace_id
    FROM public.workspace_invitations
    WHERE token_hash = p_token_hash
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.rls_resolve_share_link_workspace(p_token_hash TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT workspace_id
    FROM public.report_share_links
    WHERE token_hash = p_token_hash
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.rls_resolve_scan_run_workspace(p_scan_run_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT workspace_id
    FROM public.scan_runs
    WHERE id = p_scan_run_id
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.rls_list_stale_scan_runs(p_ref TIMESTAMPTZ)
RETURNS TABLE (id UUID, workspace_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT sr.id, sr.workspace_id
    FROM public.scan_runs AS sr
    WHERE sr.state IN ('validating', 'discovering', 'scanning', 'normalizing', 'reporting')
      AND sr.lease_expires_at IS NOT NULL
      AND sr.lease_expires_at < p_ref;
$$;

CREATE OR REPLACE FUNCTION public.rls_list_expired_accepted_risks(p_now TIMESTAMPTZ)
RETURNS TABLE (id UUID, workspace_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT f.id, f.workspace_id
    FROM public.findings AS f
    WHERE f.status = 'accepted_risk'
      AND f.accepted_risk_expires_at IS NOT NULL
      AND f.accepted_risk_expires_at < p_now;
$$;

CREATE OR REPLACE FUNCTION public.rls_list_due_scan_schedules(p_now TIMESTAMPTZ)
RETURNS TABLE (id UUID, workspace_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
    SELECT ss.id, ss.workspace_id
    FROM public.scan_schedules AS ss
    WHERE ss.enabled IS TRUE
      AND (ss.next_run_at IS NULL OR ss.next_run_at <= p_now);
$$;
"""

_GRANTS_SQL = """
REVOKE ALL ON FUNCTION public.rls_workspace_slug_exists(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_resolve_api_key_workspace(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_resolve_invitation_workspace(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_resolve_share_link_workspace(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_resolve_scan_run_workspace(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_list_stale_scan_runs(TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_list_expired_accepted_risks(TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_list_due_scan_schedules(TIMESTAMPTZ) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.rls_workspace_slug_exists(TEXT) TO app_api;
GRANT EXECUTE ON FUNCTION public.rls_resolve_api_key_workspace(TEXT) TO app_api;
GRANT EXECUTE ON FUNCTION public.rls_resolve_invitation_workspace(TEXT) TO app_api;
GRANT EXECUTE ON FUNCTION public.rls_resolve_share_link_workspace(TEXT) TO app_api;
GRANT EXECUTE ON FUNCTION public.rls_resolve_scan_run_workspace(UUID) TO app_api, app_worker;
GRANT EXECUTE ON FUNCTION public.rls_list_stale_scan_runs(TIMESTAMPTZ) TO app_worker;
GRANT EXECUTE ON FUNCTION public.rls_list_expired_accepted_risks(TIMESTAMPTZ) TO app_worker;
GRANT EXECUTE ON FUNCTION public.rls_list_due_scan_schedules(TIMESTAMPTZ) TO app_worker;
"""


def upgrade() -> None:
    for stmt in _FUNCTIONS_SQL.strip().split("$$;"):
        cleaned = stmt.strip()
        if cleaned:
            op.execute(cleaned + "$$;")
    for line in _GRANTS_SQL.strip().splitlines():
        stmt = line.strip()
        if stmt:
            op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS public.rls_list_due_scan_schedules(TIMESTAMPTZ)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_list_expired_accepted_risks(TIMESTAMPTZ)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_list_stale_scan_runs(TIMESTAMPTZ)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_resolve_scan_run_workspace(UUID)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_resolve_share_link_workspace(TEXT)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_resolve_invitation_workspace(TEXT)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_resolve_api_key_workspace(TEXT)")
    op.execute("DROP FUNCTION IF EXISTS public.rls_workspace_slug_exists(TEXT)")
