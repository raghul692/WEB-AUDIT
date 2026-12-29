export type TimeWindow = "7d" | "30d" | "90d" | "all";

export type TriageQuickFilter = "all_open" | "critical_high" | "confirmed" | "needs_review";

export interface DashboardFilterState {
  readonly timeWindow: TimeWindow;
  readonly projectId: string;
}

export interface ScanRunItem {
  readonly id: string;
  readonly project_id?: string;
  readonly target_id: string;
  readonly mode: string;
  readonly state: string;
  readonly coverage_pct: number | null;
  readonly coverage_status?: string | null;
  readonly risk_score: number | null;
  readonly formula_version?: string;
  readonly category_scores?: Readonly<Record<string, unknown>>;
  readonly stop_reason?: string | null;
  readonly created_at: string;
  readonly completed_at?: string | null;
}

export interface ScanStatusSnapshot {
  readonly id: string;
  readonly state: string;
  readonly coverage_pct: number | null;
  readonly coverage_status?: string;
  readonly risk_score: number | null;
  readonly assets_discovered: number;
  readonly engines_completed: number;
  readonly engines_total: number;
  readonly active_engine?: string | null;
}

export interface EngineJobItem {
  readonly id: string;
  readonly engine: string;
  readonly state: string;
}

export interface FindingItem {
  readonly id: string;
  readonly project_id?: string;
  readonly latest_scan_run_id?: string | null;
  readonly engine?: string;
  readonly rule_id: string;
  readonly category?: string;
  readonly title: string;
  readonly severity: string;
  readonly verification: string;
  readonly status: string;
  readonly affected_asset: string;
  readonly created_at?: string;
  readonly last_seen_at?: string;
}

export interface TargetItem {
  readonly id: string;
  readonly project_id: string;
  readonly domain: string;
  readonly url: string;
  readonly environment?: string;
  readonly verified: boolean;
  readonly verification_method?: string | null;
}

export interface ProjectItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status?: string;
}

export interface ReportItem {
  readonly id: string;
  readonly scan_run_id: string;
  readonly format: string;
  readonly version: number | string;
  readonly sha256?: string;
  readonly status: string;
  readonly generated_at?: string;
  readonly created_at: string;
}

export interface AuditLogItem {
  readonly id: string;
  readonly action: string;
  readonly resource_type: string;
  readonly resource_id?: string | null;
  readonly metadata?: Readonly<Record<string, unknown>> | null;
  readonly created_at: string;
}

export interface OverviewKpis {
  readonly avgPosture: number | null;
  readonly postureDelta: number | null;
  readonly latestFormulaVersion: string;
  readonly avgCoverage: number | null;
  readonly openFindingsCount: number;
  readonly resolvedFindingsCount: number;
  readonly criticalCount: number;
  readonly highCount: number;
  readonly mediumCount: number;
  readonly notTestedCount: number;
  readonly verifiedTargetsCount: number;
  readonly totalTargetsCount: number;
  readonly totalScansCount: number;
  readonly completedScansCount: number;
}

export interface TrajectoryPoint {
  readonly id: string;
  readonly x: number;
  readonly yPosture: number;
  readonly yCoverage: number | null;
  readonly posture: number;
  readonly coverage: number | null;
  readonly mode: string;
  readonly targetDomain: string;
  readonly dateShort: string;
  readonly dateUtc: string;
}

export interface TrajectorySeries {
  readonly points: readonly TrajectoryPoint[];
  readonly posturePolyline: string;
  readonly coveragePolyline: string;
  readonly formulaVersion: string;
  readonly hasCoverageSeries: boolean;
}

export interface DistributionSegment {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly percentage: number;
}

export interface CategoryHealthItem {
  readonly key: string;
  readonly label: string;
  readonly weightPct: number;
  readonly openCount: number;
  readonly criticalCount: number;
  readonly resolvedCount: number;
  readonly latestScore: number | null;
}
