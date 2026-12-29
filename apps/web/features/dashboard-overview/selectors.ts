import { formatDateShort, formatDateUtc } from "@/lib/api-utils";
import { CATEGORY_WEIGHTS } from "@/lib/scoring";
import type {
  CategoryHealthItem,
  DashboardFilterState,
  DistributionSegment,
  FindingItem,
  OverviewKpis,
  ScanRunItem,
  TargetItem,
  TimeWindow,
  TrajectoryPoint,
  TrajectorySeries,
  TriageQuickFilter,
} from "./types";

const WINDOW_DAYS: Readonly<Record<Exclude<TimeWindow, "all">, number>> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const CLOSED_FINDING_STATUSES = new Set(["resolved", "false_positive"]);
const ACTIVE_SCAN_STATES = new Set([
  "queued",
  "validating",
  "discovering",
  "scanning",
  "normalizing",
  "reporting",
]);

const SEVERITY_ORDER: ReadonlyArray<{ key: string; label: string }> = [
  { key: "critical", label: "Critical" },
  { key: "high", label: "High" },
  { key: "medium", label: "Medium" },
  { key: "low", label: "Low" },
  { key: "informational", label: "Info" },
];

const SEVERITY_RANK: Readonly<Record<string, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  informational: 4,
};

const VERIFICATION_ORDER: ReadonlyArray<{ key: string; label: string }> = [
  { key: "confirmed", label: "Confirmed" },
  { key: "likely", label: "Likely" },
  { key: "potential", label: "Potential" },
  { key: "not_tested", label: "Not tested" },
  { key: "not_reproducible", label: "Not reproducible" },
  { key: "not_applicable", label: "N/A" },
];

const TRAJECTORY_LEFT = 40;
const TRAJECTORY_RIGHT = 620;
const TRAJECTORY_TOP = 18;
const TRAJECTORY_BOTTOM = 162;

function isWithinCutoff(isoDate: string | undefined, cutoffMs: number | null): boolean {
  if (cutoffMs === null || !isoDate) return true;
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return true;
  return ms >= cutoffMs;
}

function matchesProject(projectId: string | undefined, filterProjectId: string): boolean {
  if (!filterProjectId || filterProjectId === "all") return true;
  return projectId === filterProjectId;
}

function computeAverage(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const total = values.reduce((acc, value) => acc + value, 0);
  return total / values.length;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function toChartY(value: number): number {
  const span = TRAJECTORY_BOTTOM - TRAJECTORY_TOP;
  return TRAJECTORY_BOTTOM - (clampScore(value) / 100) * span;
}

export function isOpenFinding(finding: Pick<FindingItem, "status">): boolean {
  return !CLOSED_FINDING_STATUSES.has(finding.status);
}

export function filterOverviewData(
  data: {
    readonly scans: readonly ScanRunItem[];
    readonly findings: readonly FindingItem[];
    readonly targets: readonly TargetItem[];
  },
  filters: DashboardFilterState,
  nowMs: number = Date.now()
): {
  readonly scans: ScanRunItem[];
  readonly findings: FindingItem[];
  readonly targets: TargetItem[];
} {
  const days = filters.timeWindow === "all" ? null : WINDOW_DAYS[filters.timeWindow];
  const cutoffMs = days === null ? null : nowMs - days * 86_400_000;

  return {
    scans: data.scans.filter(
      (scan) =>
        matchesProject(scan.project_id, filters.projectId) &&
        isWithinCutoff(scan.created_at, cutoffMs)
    ),
    findings: data.findings.filter(
      (finding) =>
        matchesProject(finding.project_id, filters.projectId) &&
        isWithinCutoff(finding.created_at ?? finding.last_seen_at, cutoffMs)
    ),
    targets: data.targets.filter((target) => matchesProject(target.project_id, filters.projectId)),
  };
}

export function computeOverviewKpis(
  scans: readonly ScanRunItem[],
  findings: readonly FindingItem[],
  targets: readonly TargetItem[]
): OverviewKpis {
  const scored = scans.filter((scan) => typeof scan.risk_score === "number");
  const covered = scans.filter((scan) => typeof scan.coverage_pct === "number");
  const openFindings = findings.filter(isOpenFinding);
  const resolvedCount = findings.filter((finding) => finding.status === "resolved").length;

  const latestVersion = scored[0]?.formula_version || "1.0.0";
  const compatible = scored.filter(
    (scan) => (scan.formula_version || "1.0.0") === latestVersion
  );
  const postureDelta =
    compatible.length >= 2
      ? (compatible[0].risk_score as number) - (compatible[1].risk_score as number)
      : null;

  return {
    avgPosture: computeAverage(scored.map((scan) => scan.risk_score as number)),
    postureDelta,
    latestFormulaVersion: latestVersion,
    avgCoverage: computeAverage(covered.map((scan) => scan.coverage_pct as number)),
    openFindingsCount: openFindings.length,
    resolvedFindingsCount: resolvedCount,
    criticalCount: openFindings.filter((f) => f.severity === "critical").length,
    highCount: openFindings.filter((f) => f.severity === "high").length,
    mediumCount: openFindings.filter((f) => f.severity === "medium").length,
    notTestedCount: findings.filter((f) => f.verification === "not_tested").length,
    verifiedTargetsCount: targets.filter((t) => t.verified).length,
    totalTargetsCount: targets.length,
    totalScansCount: scans.length,
    completedScansCount: scans.filter((s) => s.state === "completed").length,
  };
}

export function buildTrajectorySeries(
  scans: readonly ScanRunItem[],
  targets: readonly TargetItem[]
): TrajectorySeries {
  const scored = scans.filter((scan) => typeof scan.risk_score === "number");
  if (scored.length === 0) {
    return {
      points: [],
      posturePolyline: "",
      coveragePolyline: "",
      formulaVersion: "1.0.0",
      hasCoverageSeries: false,
    };
  }

  const targetById = new Map(targets.map((target) => [target.id, target.domain]));
  const formulaVersion = scored[0].formula_version || "1.0.0";
  const chronological = scored
    .filter((scan) => (scan.formula_version || "1.0.0") === formulaVersion)
    .slice(0, 14)
    .reverse();

  const spanX = TRAJECTORY_RIGHT - TRAJECTORY_LEFT;
  const points: TrajectoryPoint[] = chronological.map((scan, index) => {
    const posture = clampScore(scan.risk_score as number);
    const coverage =
      typeof scan.coverage_pct === "number" ? clampScore(scan.coverage_pct) : null;
    const x =
      chronological.length > 1
        ? TRAJECTORY_LEFT + (index / (chronological.length - 1)) * spanX
        : TRAJECTORY_LEFT + spanX / 2;

    return {
      id: scan.id,
      x,
      yPosture: toChartY(posture),
      yCoverage: coverage === null ? null : toChartY(coverage),
      posture,
      coverage,
      mode: scan.mode || "public",
      targetDomain: targetById.get(scan.target_id) || "Target",
      dateShort: formatDateShort(scan.created_at),
      dateUtc: formatDateUtc(scan.created_at),
    };
  });

  const posturePolyline = points
    .map((pt) => `${pt.x.toFixed(1)},${pt.yPosture.toFixed(1)}`)
    .join(" ");
  const coveragePoints = points.filter((pt) => pt.yCoverage !== null);
  const coveragePolyline = coveragePoints
    .map((pt) => `${pt.x.toFixed(1)},${(pt.yCoverage as number).toFixed(1)}`)
    .join(" ");

  return {
    points,
    posturePolyline,
    coveragePolyline,
    formulaVersion,
    hasCoverageSeries: coveragePoints.length >= 2,
  };
}

function buildDistribution(
  items: readonly FindingItem[],
  order: ReadonlyArray<{ key: string; label: string }>,
  picker: (item: FindingItem) => string
): DistributionSegment[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = picker(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const total = items.length;
  return order.map(({ key, label }) => {
    const count = counts.get(key) ?? 0;
    const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
    return { key, label, count, percentage };
  });
}

export function computeSeverityDistribution(
  findings: readonly FindingItem[]
): DistributionSegment[] {
  const openFindings = findings.filter(isOpenFinding);
  return buildDistribution(openFindings, SEVERITY_ORDER, (f) => f.severity);
}

export function computeVerificationBreakdown(
  findings: readonly FindingItem[]
): DistributionSegment[] {
  return buildDistribution(findings, VERIFICATION_ORDER, (f) => f.verification);
}

function readCategoryScore(
  scores: Readonly<Record<string, unknown>> | undefined,
  key: string
): number | null {
  if (!scores) return null;
  const direct = scores[key];
  if (typeof direct === "number" && !Number.isNaN(direct)) return direct;
  const nested = scores.categories;
  if (typeof nested === "object" && nested !== null && !Array.isArray(nested)) {
    const val = (nested as Record<string, unknown>)[key];
    if (typeof val === "number" && !Number.isNaN(val)) return val;
  }
  return null;
}

export function computeCategoryHealth(
  scans: readonly ScanRunItem[],
  findings: readonly FindingItem[]
): CategoryHealthItem[] {
  const latestScored = scans.find((scan) => scan.category_scores && typeof scan.risk_score === "number");

  return CATEGORY_WEIGHTS.map((cat) => {
    const matched = findings.filter((f) => (f.category || "security") === cat.key);
    const open = matched.filter(isOpenFinding);
    const criticalCount = open.filter((f) => f.severity === "critical").length;
    const resolvedCount = matched.filter((f) => f.status === "resolved").length;

    return {
      key: cat.key,
      label: cat.label,
      weightPct: cat.weightPct,
      openCount: open.length,
      criticalCount,
      resolvedCount,
      latestScore: readCategoryScore(latestScored?.category_scores, cat.key),
    };
  });
}

function matchesQuickFilter(finding: FindingItem, filter: TriageQuickFilter): boolean {
  if (filter === "critical_high") {
    return finding.severity === "critical" || finding.severity === "high";
  }
  if (filter === "confirmed") {
    return finding.verification === "confirmed";
  }
  if (filter === "needs_review") {
    return finding.verification === "likely" || finding.verification === "potential";
  }
  return true;
}

export function filterPriorityFindings(
  findings: readonly FindingItem[],
  filter: TriageQuickFilter
): FindingItem[] {
  return findings
    .filter(isOpenFinding)
    .filter((finding) => matchesQuickFilter(finding, filter))
    .slice()
    .sort((a, b) => (SEVERITY_RANK[a.severity] ?? 5) - (SEVERITY_RANK[b.severity] ?? 5));
}

export function findActiveScan(scans: readonly ScanRunItem[]): ScanRunItem | null {
  return scans.find((scan) => ACTIVE_SCAN_STATES.has(scan.state)) ?? null;
}
