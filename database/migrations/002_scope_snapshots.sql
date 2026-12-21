-- =============================================================================
-- Website Audit - Phase 2: Scope Snapshots (Spec v1.1 Compliant)
-- =============================================================================

CREATE TABLE scope_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    target_id UUID NOT NULL,
    snapshot_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    scope_hash VARCHAR(64) NOT NULL DEFAULT '',
    rule_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_scope_snapshot_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_scope_snapshot_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_scope_snapshot_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_scope_snapshot_scan_run
        UNIQUE (scan_run_id)
);

CREATE INDEX idx_scope_snapshots_workspace_id ON scope_snapshots(workspace_id);
CREATE INDEX idx_scope_snapshots_scan_run_id ON scope_snapshots(scan_run_id);
CREATE INDEX idx_scope_snapshots_target_id ON scope_snapshots(target_id);

ALTER TABLE scope_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY scope_snapshot_tenant_isolation ON scope_snapshots
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);
