// Shared TypeScript types for Website Audit (IEEE Spec v1.1)

export type RBACRole = "owner" | "admin" | "analyst" | "developer" | "viewer";
export type ScanMode = "public" | "deep";
export type ScanState =
  | "queued"
  | "validating"
  | "discovering"
  | "scanning"
  | "normalizing"
  | "reporting"
  | "completed"
  | "completed_with_warnings"
  | "failed"
  | "cancelled"
  | "expired"
  | "rejected";
export type JobState =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "skipped"
  | "not_applicable"
  | "not_tested";
export type SeverityLevel = "critical" | "high" | "medium" | "low" | "informational";
export type ConfidenceLevel = "low" | "medium" | "high";
export type VerificationStatus =
  | "confirmed"
  | "likely"
  | "potential"
  | "not_reproducible"
  | "not_tested"
  | "not_applicable";
export type WorkflowStatus =
  | "new"
  | "triaged"
  | "accepted"
  | "in_progress"
  | "fixed_pending_verification"
  | "resolved"
  | "accepted_risk"
  | "false_positive"
  | "reopened";
export type EvidenceSource =
  | "public_observation"
  | "source_review"
  | "runtime_authenticated"
  | "db_metadata";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  description?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Target {
  id: string;
  workspace_id: string;
  project_id: string;
  domain: string;
  url: string;
  canonical_host: string;
  environment: string;
  verified: boolean;
  verification_method?: string;
  created_at: string;
  updated_at: string;
}

export interface ScanRun {
  id: string;
  workspace_id: string;
  project_id: string;
  target_id: string;
  profile_id?: string;
  mode: ScanMode;
  state: ScanState;
  formula_version: string;
  coverage_pct: number | null;
  risk_score: number | null;
  category_scores: Record<string, any>;
  scope_hash: string;
  started_at: string;
  completed_at?: string;
  budget_consumed: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface Finding {
  id: string;
  workspace_id: string;
  project_id: string;
  latest_scan_run_id?: string;
  engine: string;
  rule_id: string;
  rule_version: string;
  category: string;
  severity: SeverityLevel;
  original_severity: SeverityLevel;
  confidence: ConfidenceLevel;
  confidence_rationale?: string;
  verification: VerificationStatus;
  status: WorkflowStatus;
  title: string;
  description: string;
  recommendation?: string;
  ai_advisory?: Record<string, any>;
  affected_asset: string;
  location_pointer: string;
  coverage_completed: boolean;
  fingerprint: string;
  first_seen_at: string;
  last_seen_at: string;
  created_at: string;
}
