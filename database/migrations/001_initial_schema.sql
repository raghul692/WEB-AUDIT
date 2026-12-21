-- =============================================================================
-- Website Audit - Initial Database Schema (Spec v1.1 Compliant)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =============================================================================
-- Custom Types / Enums (Strict Spec State Taxonomy)
-- =============================================================================

CREATE TYPE rbac_role AS ENUM ('owner', 'admin', 'analyst', 'developer', 'viewer');

CREATE TYPE scan_mode AS ENUM ('public', 'deep');

CREATE TYPE scan_state AS ENUM (
    'queued',
    'validating',
    'discovering',
    'scanning',
    'normalizing',
    'reporting',
    'completed',
    'completed_with_warnings',
    'failed',
    'cancelled',
    'rejected'
);

CREATE TYPE job_state AS ENUM (
    'queued',
    'running',
    'completed',
    'failed',
    'cancelled',
    'skipped',
    'not_applicable',
    'not_tested'
);

CREATE TYPE check_state AS ENUM (
    'planned',
    'running',
    'passed',
    'failed',
    'skipped',
    'not_applicable',
    'not_tested'
);

CREATE TYPE severity_level AS ENUM (
    'critical',
    'high',
    'medium',
    'low',
    'informational'
);

CREATE TYPE confidence_level AS ENUM ('low', 'medium', 'high');

CREATE TYPE verification_status AS ENUM (
    'confirmed',
    'likely',
    'potential',
    'not_reproducible',
    'not_tested',
    'not_applicable'
);

CREATE TYPE workflow_status AS ENUM (
    'new',
    'triaged',
    'accepted_risk',
    'in_progress',
    'fixed_pending_verification',
    'resolved',
    'reopened',
    'false_positive'
);

CREATE TYPE challenge_type AS ENUM ('dns_txt', 'http_file');

CREATE TYPE artifact_content_type AS ENUM (
    'text/plain',
    'text/html',
    'application/json',
    'image/png',
    'image/jpeg',
    'application/pdf'
);

-- =============================================================================
-- Users (Identity)
-- =============================================================================

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Workspaces (Tenant Boundary)
-- =============================================================================

CREATE TABLE workspaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE,
    plan VARCHAR(50) NOT NULL DEFAULT 'free',
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closing')),
    data_region VARCHAR(50) NOT NULL DEFAULT 'us-east-1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Workspace Memberships (User-Workspace RBAC)
-- =============================================================================

CREATE TABLE workspace_memberships (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    user_id UUID NOT NULL,
    role rbac_role NOT NULL DEFAULT 'viewer',
    invitation_state VARCHAR(30) NOT NULL DEFAULT 'active',
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_membership_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_membership_user
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT uq_membership_workspace_user
        UNIQUE (workspace_id, user_id)
);

-- =============================================================================
-- Projects (Logical grouping within a workspace)
-- =============================================================================

CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(120) NOT NULL,
    description TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_project_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT uq_project_workspace_slug
        UNIQUE (workspace_id, slug),
    CONSTRAINT uq_project_workspace_id
        UNIQUE (workspace_id, id)
);

-- =============================================================================
-- Targets (Auditable website targets)
-- =============================================================================

CREATE TABLE targets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,
    domain VARCHAR(255) NOT NULL,
    url TEXT NOT NULL,
    canonical_host VARCHAR(255) NOT NULL,
    environment VARCHAR(50) NOT NULL DEFAULT 'production',
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    verification_method challenge_type,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_target_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_target_project
        FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_target_project_domain
        UNIQUE (project_id, domain),
    CONSTRAINT uq_target_workspace_id
        UNIQUE (workspace_id, id)
);

-- =============================================================================
-- Ownership Challenges (Domain verification)
-- =============================================================================

CREATE TABLE ownership_challenges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    target_id UUID NOT NULL,
    challenge_type challenge_type NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    token_preview VARCHAR(16),
    expires_at TIMESTAMPTZ NOT NULL,
    verified_at TIMESTAMPTZ,
    result VARCHAR(50) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_ownership_challenge_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_ownership_challenge_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE
);

-- =============================================================================
-- Scope Rules (Crawl allow/deny patterns)
-- =============================================================================

CREATE TABLE scope_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    target_id UUID NOT NULL,
    rule_type VARCHAR(50) NOT NULL DEFAULT 'path',
    pattern VARCHAR(500) NOT NULL,
    is_include BOOLEAN NOT NULL DEFAULT TRUE,
    priority INTEGER NOT NULL DEFAULT 100,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_scope_rule_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_scope_rule_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE
);

-- =============================================================================
-- Scan Profiles (Reusable scan configuration)
-- =============================================================================

CREATE TABLE scan_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    name VARCHAR(255) NOT NULL,
    mode scan_mode NOT NULL DEFAULT 'public',
    version VARCHAR(50) NOT NULL DEFAULT '1.0.0',
    engines JSONB NOT NULL DEFAULT '[]'::jsonb,
    budget_limits JSONB NOT NULL DEFAULT '{}'::jsonb,
    policy JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_scan_profile_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT uq_scan_profile_workspace_id
        UNIQUE (workspace_id, id)
);

-- =============================================================================
-- Scan Runs (Top-level scan execution)
-- =============================================================================

CREATE TABLE scan_runs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,
    target_id UUID NOT NULL,
    profile_id UUID,
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    mode scan_mode NOT NULL DEFAULT 'public',
    state scan_state NOT NULL DEFAULT 'queued',
    idempotency_key VARCHAR(255),
    profile_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    scope_hash VARCHAR(64) NOT NULL DEFAULT '',
    formula_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    coverage_pct NUMERIC(5,2),
    risk_score NUMERIC(5,2),
    category_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    authorization_record JSONB NOT NULL DEFAULT '{}'::jsonb,
    budget_consumed JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_scan_run_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_scan_run_project
        FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_scan_run_target
        FOREIGN KEY (workspace_id, target_id) REFERENCES targets(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_scan_run_profile
        FOREIGN KEY (profile_id) REFERENCES scan_profiles(id) ON DELETE SET NULL,
    CONSTRAINT uq_scan_run_workspace_id
        UNIQUE (workspace_id, id),
    CONSTRAINT uq_scan_run_idempotency
        UNIQUE (workspace_id, idempotency_key)
);

-- =============================================================================
-- Engine Jobs (Individual engine execution within a scan run)
-- =============================================================================

CREATE TABLE engine_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    engine VARCHAR(100) NOT NULL,
    engine_version VARCHAR(50) NOT NULL DEFAULT '1.0.0',
    state job_state NOT NULL DEFAULT 'queued',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    deadline_at TIMESTAMPTZ,
    worker_ref VARCHAR(255),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_engine_job_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_engine_job_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_engine_job_scan_run_engine
        UNIQUE (scan_run_id, engine)
);

-- =============================================================================
-- Findings (Durable issue identity scoped to workspace + fingerprint)
-- =============================================================================

CREATE TABLE findings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,
    latest_scan_run_id UUID,
    engine VARCHAR(100) NOT NULL,
    rule_id VARCHAR(100) NOT NULL,
    rule_version VARCHAR(50) NOT NULL,
    category VARCHAR(50) NOT NULL DEFAULT 'security',
    severity severity_level NOT NULL,
    original_severity severity_level NOT NULL,
    severity_override_reason TEXT,
    confidence confidence_level NOT NULL DEFAULT 'medium',
    confidence_rationale TEXT,
    verification verification_status NOT NULL DEFAULT 'not_tested',
    status workflow_status NOT NULL DEFAULT 'new',
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    recommendation TEXT,
    remediation_guidance JSONB,
    ai_advisory JSONB,
    affected_asset TEXT NOT NULL,
    location_pointer VARCHAR(500) NOT NULL DEFAULT '',
    assignee_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    due_at TIMESTAMPTZ,
    accepted_risk_expires_at TIMESTAMPTZ,
    false_positive_reason TEXT,
    coverage_completed BOOLEAN NOT NULL DEFAULT FALSE,
    fingerprint VARCHAR(64) NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_finding_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_finding_project
        FOREIGN KEY (workspace_id, project_id) REFERENCES projects(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_finding_latest_scan_run
        FOREIGN KEY (workspace_id, latest_scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE SET NULL,
    CONSTRAINT uq_finding_workspace_fingerprint
        UNIQUE (workspace_id, fingerprint),
    CONSTRAINT uq_finding_workspace_id
        UNIQUE (workspace_id, id)
);

-- =============================================================================
-- Finding Occurrences (Run-specific manifestations of durable findings)
-- =============================================================================

CREATE TABLE finding_occurrences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    finding_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    asset_id UUID,
    target_url TEXT NOT NULL,
    location VARCHAR(500) NOT NULL DEFAULT '',
    evidence_ref VARCHAR(500),
    evidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    line_number INTEGER,
    selector VARCHAR(500),
    engine_version VARCHAR(50) NOT NULL DEFAULT '1.0.0',
    verification verification_status NOT NULL DEFAULT 'not_tested',
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    snapshot_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_occurrence_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_occurrence_finding
        FOREIGN KEY (workspace_id, finding_id) REFERENCES findings(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_occurrence_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_occurrence_workspace_id
        UNIQUE (workspace_id, id)
);

-- =============================================================================
-- Evidence Artifacts (Sanitized evidence in object storage)
-- =============================================================================

CREATE TABLE evidence_artifacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    occurrence_id UUID NOT NULL,
    content_type artifact_content_type NOT NULL,
    sanitized BOOLEAN NOT NULL DEFAULT TRUE,
    redaction_state VARCHAR(50) NOT NULL DEFAULT 'redacted',
    storage_key VARCHAR(500) NOT NULL,
    size_bytes BIGINT NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_evidence_artifact_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_evidence_artifact_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_evidence_artifact_occurrence
        FOREIGN KEY (workspace_id, occurrence_id) REFERENCES finding_occurrences(workspace_id, id) ON DELETE CASCADE
);

-- =============================================================================
-- Reports (Generated immutable audit reports)
-- =============================================================================

CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    scan_run_id UUID NOT NULL,
    format VARCHAR(20) NOT NULL DEFAULT 'pdf',
    version INTEGER NOT NULL DEFAULT 1,
    storage_key VARCHAR(500) NOT NULL,
    sha256 VARCHAR(64) NOT NULL DEFAULT '',
    status VARCHAR(30) NOT NULL DEFAULT 'ready',
    signed_url TEXT,
    expires_at TIMESTAMPTZ,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_report_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
    CONSTRAINT fk_report_scan_run
        FOREIGN KEY (workspace_id, scan_run_id) REFERENCES scan_runs(workspace_id, id) ON DELETE CASCADE,
    CONSTRAINT uq_report_workspace_id
        UNIQUE (workspace_id, id)
);

-- =============================================================================
-- Audit Logs (Immutable audit trail)
-- =============================================================================

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL,
    actor_id UUID,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id UUID,
    request_id VARCHAR(100),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_audit_log_workspace
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

-- =============================================================================
-- Indexes
-- =============================================================================

CREATE INDEX idx_memberships_workspace_id ON workspace_memberships(workspace_id);
CREATE INDEX idx_memberships_user_id ON workspace_memberships(user_id);
CREATE INDEX idx_projects_workspace_id ON projects(workspace_id);
CREATE INDEX idx_targets_workspace_id ON targets(workspace_id);
CREATE INDEX idx_targets_project_id ON targets(project_id);
CREATE INDEX idx_targets_domain ON targets(domain);
CREATE INDEX idx_ownership_challenges_target_id ON ownership_challenges(target_id);
CREATE INDEX idx_scope_rules_target_id ON scope_rules(target_id);
CREATE INDEX idx_scan_profiles_workspace_id ON scan_profiles(workspace_id);
CREATE INDEX idx_scan_runs_workspace_id ON scan_runs(workspace_id);
CREATE INDEX idx_scan_runs_project_id ON scan_runs(project_id);
CREATE INDEX idx_scan_runs_target_id ON scan_runs(target_id);
CREATE INDEX idx_scan_runs_state ON scan_runs(state);
CREATE INDEX idx_scan_runs_created_at ON scan_runs(created_at);
CREATE INDEX idx_engine_jobs_scan_run_id ON engine_jobs(scan_run_id);
CREATE INDEX idx_engine_jobs_state ON engine_jobs(state);
CREATE INDEX idx_findings_workspace_status_sev ON findings(workspace_id, status, severity);
CREATE INDEX idx_findings_project_id ON findings(project_id);
CREATE INDEX idx_findings_rule_id ON findings(rule_id);
CREATE INDEX idx_findings_fingerprint ON findings(fingerprint);
CREATE INDEX idx_finding_occurrences_finding_id ON finding_occurrences(finding_id);
CREATE INDEX idx_finding_occurrences_scan_run_id ON finding_occurrences(scan_run_id);
CREATE INDEX idx_evidence_artifacts_occurrence_id ON evidence_artifacts(occurrence_id);
CREATE INDEX idx_reports_workspace_id ON reports(workspace_id);
CREATE INDEX idx_reports_scan_run_id ON reports(scan_run_id);
CREATE INDEX idx_audit_logs_workspace_id ON audit_logs(workspace_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);

-- =============================================================================
-- Row-Level Security (RLS) Policies (Transaction-Local Context)
-- =============================================================================

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ownership_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE scope_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE engine_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE finding_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Workspaces: readable if user is member or current_workspace_id matches
CREATE POLICY workspace_select ON workspaces
    FOR SELECT USING (
        id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID
        OR id IN (
            SELECT workspace_id FROM workspace_memberships
            WHERE user_id = NULLIF(current_setting('app.current_user_id', true), '')::UUID
        )
    );

CREATE POLICY workspace_insert ON workspaces
    FOR INSERT WITH CHECK (
        NULLIF(current_setting('app.current_user_id', true), '') IS NOT NULL
    );

CREATE POLICY workspace_update ON workspaces
    FOR UPDATE USING (
        id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID
    );

CREATE POLICY membership_select ON workspace_memberships
    FOR SELECT USING (
        workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::UUID
    );

CREATE POLICY membership_insert ON workspace_memberships
    FOR INSERT WITH CHECK (
        NULLIF(current_setting('app.current_user_id', true), '') IS NOT NULL
    );

CREATE POLICY membership_update ON workspace_memberships
    FOR UPDATE USING (
        workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID
    );

CREATE POLICY membership_delete ON workspace_memberships
    FOR DELETE USING (
        workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID
    );

-- Standard workspace-scoped tenant isolation policies
CREATE POLICY project_tenant_isolation ON projects
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY target_tenant_isolation ON targets
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY ownership_challenge_tenant_isolation ON ownership_challenges
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY scope_rule_tenant_isolation ON scope_rules
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY scan_profile_tenant_isolation ON scan_profiles
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY scan_run_tenant_isolation ON scan_runs
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY engine_job_tenant_isolation ON engine_jobs
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY finding_tenant_isolation ON findings
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY finding_occurrence_tenant_isolation ON finding_occurrences
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY evidence_artifact_tenant_isolation ON evidence_artifacts
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY report_tenant_isolation ON reports
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);

CREATE POLICY audit_log_tenant_isolation ON audit_logs
    FOR ALL
    USING (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID)
    WITH CHECK (workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')::UUID);
