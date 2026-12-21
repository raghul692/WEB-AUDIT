-- =============================================================================
-- Website Audit - Phase 3: Complete Spec Schema (v1.1)
-- =============================================================================

-- workspace_invitations: single-use expiring invitations for workspace membership
CREATE TABLE workspace_invitations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    email VARCHAR(255) NOT NULL,
    role rbac_role NOT NULL DEFAULT 'viewer',
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_invitation_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT uq_invitation_token_hash
        UNIQUE (token_hash)
);

-- workspace_api_keys: per-workspace API keys with hashed secrets
CREATE TABLE workspace_api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL DEFAULT 'default',
    key_prefix VARCHAR(32) NOT NULL,
    hashed_secret VARCHAR(255) NOT NULL,
    scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_api_key_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT uq_api_key_prefix_unique
        UNIQUE (workspace_id, key_prefix)
);

-- target_domains: tracked verified domains per target
CREATE TABLE target_domains (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    target_id UUID NOT NULL,
    hostname VARCHAR(255) NOT NULL,
    verification_method challenge_type,
    proof_digest VARCHAR(512),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_domain_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_domain_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_domain_target_hostname
        UNIQUE (target_id, hostname)
);

-- scan_events: immutable lifecycle event stream for scan runs
CREATE TABLE scan_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_service VARCHAR(100),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_scan_event_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_scan_event_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE
);

-- scan_assets: discovered URLs and assets during scan
CREATE TABLE scan_assets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    target_id UUID NOT NULL,
    asset_type VARCHAR(50) NOT NULL DEFAULT 'page',
    discovered_url TEXT NOT NULL,
    canonical_url TEXT,
    source VARCHAR(100) NOT NULL DEFAULT 'crawler',
    status_code INTEGER,
    content_type VARCHAR(120),
    response_time_ms BIGINT,
    fetch_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    scope_disposition VARCHAR(30) NOT NULL DEFAULT 'include',
    depth INTEGER NOT NULL DEFAULT 0,
    parent_asset_id UUID,
    discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_asset_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_asset_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_asset_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_asset_parent
        FOREIGN KEY (parent_asset_id) REFERENCES scan_assets(id) ON DELETE SET NULL,
    CONSTRAINT uq_scan_asset_workspace_id
        UNIQUE (workspace_id, id)
);

-- network_observations: per-hop timing & redirect chain telemetry
CREATE TABLE network_observations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    scan_asset_id UUID NOT NULL,
    method VARCHAR(16) NOT NULL DEFAULT 'GET',
    observed_url TEXT NOT NULL,
    redirect_chain JSONB NOT NULL DEFAULT '[]'::jsonb,
    final_status_code INTEGER,
    final_redirect_url TEXT,
    response_time_ms BIGINT,
    tls_version VARCHAR(20),
    tls_cipher_suite VARCHAR(100),
    sanitized_headers JSONB NOT NULL DEFAULT '{}'::jsonb,
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_observation_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_observation_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_observation_asset
        FOREIGN KEY (workspace_id, scan_asset_id) REFERENCES scan_assets(workspace_id, id) ON DELETE CASCADE
);

-- finding_status_history: immutable history of workflow/severity/verification changes
CREATE TABLE finding_status_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    finding_id UUID NOT NULL,
    old_status workflow_status NOT NULL,
    new_status workflow_status NOT NULL,
    old_severity severity_level,
    new_severity severity_level,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    changed_by UUID NOT NULL,
    rationale TEXT,
    CONSTRAINT fk_status_history_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_status_history_finding
        FOREIGN KEY (workspace_id, finding_id) REFERENCES findings(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_status_history_changer
        FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE RESTRICT
);

-- finding_comments: threaded comments on findings
CREATE TABLE finding_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    finding_id UUID NOT NULL,
    user_id UUID NOT NULL,
    comment TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    parent_comment_id UUID,
    thread_level INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_comment_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_comment_finding
        FOREIGN KEY (workspace_id, finding_id) REFERENCES findings(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_comment_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_comment_parent
        FOREIGN KEY (parent_comment_id) REFERENCES finding_comments(id) ON DELETE CASCADE
);

-- report_share_links: expiring, revocable external share links for reports
CREATE TABLE report_share_links (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    report_id UUID NOT NULL,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    passphrase_hash VARCHAR(255),
    max_downloads INTEGER,
    download_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_share_link_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_share_link_report
        FOREIGN KEY (workspace_id, report_id) REFERENCES reports(workspace_id, id) ON DELETE CASCADE
);

-- integrations: external provider metadata (GitHub, OpenAPI, DB, etc.)
CREATE TABLE integrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    provider VARCHAR(50) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'connected',
    external_account_ref VARCHAR(255),
    scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_integration_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT uq_integration_workspace_id
        UNIQUE (workspace_id, id)
);

-- integration_credentials: opaque secret references separated from metadata
CREATE TABLE integration_credentials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    integration_id UUID NOT NULL,
    secret_manager_ref VARCHAR(500) NOT NULL,
    key_version INTEGER NOT NULL DEFAULT 1,
    secret_preview VARCHAR(16),
    expires_at TIMESTAMPTZ,
    last_rotated_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_cred_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_cred_integration
        FOREIGN KEY (workspace_id, integration_id) REFERENCES integrations(workspace_id, id) ON DELETE CASCADE
);

-- repository_links: pinned git repositories connected for deep audit
CREATE TABLE repository_links (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    integration_id UUID NOT NULL,
    project_id UUID,
    owner_repo VARCHAR(255) NOT NULL,
    default_branch VARCHAR(120) NOT NULL DEFAULT 'main',
    last_commit_sha VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_repo_link_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_repo_link_integration
        FOREIGN KEY (workspace_id, integration_id) REFERENCES integrations(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_repo_link_project
        FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, id) ON DELETE SET NULL
);

-- api_specifications: OpenAPI / Swagger specs attached to targets
CREATE TABLE api_specifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    target_id UUID NOT NULL,
    source_type VARCHAR(30) NOT NULL DEFAULT 'upload',
    storage_key VARCHAR(500) NOT NULL DEFAULT '',
    spec_version VARCHAR(30) NOT NULL DEFAULT '3.1.0',
    digest VARCHAR(64) NOT NULL,
    spec_content JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_api_spec_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_api_spec_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE
);

-- database_connections: read-only catalog inspection connections
CREATE TABLE database_connections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    target_id UUID NOT NULL,
    engine_type VARCHAR(30) NOT NULL DEFAULT 'postgresql',
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL DEFAULT 5432,
    database_name VARCHAR(120) NOT NULL,
    secret_ref VARCHAR(500) NOT NULL,
    allowed_schemas JSONB NOT NULL DEFAULT '["public"]'::jsonb,
    last_tested_at TIMESTAMPTZ,
    permission_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_db_conn_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_db_conn_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE
);

-- webhook_endpoints: registered webhook URLs per workspace
CREATE TABLE webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    url VARCHAR(500) NOT NULL,
    secret_ref VARCHAR(500),
    secret_hash VARCHAR(255),
    event_types JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_verified_at TIMESTAMPTZ,
    CONSTRAINT fk_wh_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT uq_webhook_url_unique
        UNIQUE (workspace_id, url),
    CONSTRAINT uq_webhook_workspace_id
        UNIQUE (workspace_id, id)
);

-- webhook_deliveries: delivery attempt log (append-only)
CREATE TABLE webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    webhook_endpoint_id UUID NOT NULL,
    event_id UUID NOT NULL DEFAULT uuid_generate_v4(),
    event_type VARCHAR(100) NOT NULL,
    payload_hash VARCHAR(64) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    response_code INTEGER,
    response_body TEXT,
    attempt_number INTEGER NOT NULL DEFAULT 1,
    next_retry_at TIMESTAMPTZ,
    tried_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    CONSTRAINT fk_wh_delivery_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_wh_delivery_endpoint
        FOREIGN KEY (workspace_id, webhook_endpoint_id) REFERENCES webhook_endpoints(workspace_id, id) ON DELETE CASCADE
);

-- usage_records: append-only metering for quotas
CREATE TABLE usage_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    resource_id UUID,
    amount INTEGER NOT NULL DEFAULT 1,
    unit VARCHAR(50) NOT NULL DEFAULT 'count',
    period VARCHAR(30) NOT NULL DEFAULT 'monthly',
    consumed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT fk_usage_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

-- =============================================================================
-- Indexes
-- =============================================================================

CREATE INDEX idx_workspace_invitations_ws ON workspace_invitations(workspace_id);
CREATE INDEX idx_workspace_api_keys_ws ON workspace_api_keys(workspace_id);
CREATE INDEX idx_target_domains_target ON target_domains(target_id);
CREATE INDEX idx_scan_events_scan_run ON scan_events(scan_run_id, created_at);
CREATE INDEX idx_scan_assets_scan_run ON scan_assets(scan_run_id);
CREATE INDEX idx_network_observations_asset ON network_observations(scan_asset_id);
CREATE INDEX idx_finding_status_history_finding ON finding_status_history(finding_id, changed_at);
CREATE INDEX idx_finding_comments_finding ON finding_comments(finding_id, created_at);
CREATE INDEX idx_report_share_links_report ON report_share_links(report_id);
CREATE INDEX idx_integrations_ws ON integrations(workspace_id);
CREATE INDEX idx_webhook_deliveries_endpoint ON webhook_deliveries(webhook_endpoint_id, tried_at);
CREATE INDEX idx_usage_records_ws ON usage_records(workspace_id, consumed_at);

-- =============================================================================
-- Row-Level Security (RLS) Policies
-- =============================================================================

ALTER TABLE workspace_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE target_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE network_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE finding_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE finding_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE repository_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_specifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE database_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_invitation_tenant ON workspace_invitations
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY workspace_api_key_tenant ON workspace_api_keys
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY target_domain_tenant ON target_domains
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY scan_event_tenant ON scan_events
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY scan_asset_tenant ON scan_assets
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY network_observation_tenant ON network_observations
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY finding_status_history_tenant ON finding_status_history
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY finding_comment_tenant ON finding_comments
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY report_share_link_tenant ON report_share_links
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY integration_tenant ON integrations
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY integration_credential_tenant ON integration_credentials
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY repository_link_tenant ON repository_links
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY api_specification_tenant ON api_specifications
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY database_connection_tenant ON database_connections
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY webhook_endpoint_tenant ON webhook_endpoints
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY webhook_delivery_tenant ON webhook_deliveries
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY usage_record_tenant ON usage_records
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);
