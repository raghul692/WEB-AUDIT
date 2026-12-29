import { describe, expect, it } from "@jest/globals";
import {
  buildTrajectorySeries,
  computeCategoryHealth,
  computeOverviewKpis,
  computeSeverityDistribution,
  computeVerificationBreakdown,
  filterOverviewData,
  filterPriorityFindings,
  findActiveScan,
} from "../selectors";
import type { FindingItem, ScanRunItem, TargetItem } from "../types";

const NOW_MS = Date.UTC(2026, 11, 29, 12, 0, 0);

const SAMPLE_TARGETS: TargetItem[] = [
  {
    id: "t-1",
    project_id: "proj-a",
    domain: "app.example.com",
    url: "https://app.example.com",
    verified: true,
    verification_method: "dns_txt",
  },
  {
    id: "t-2",
    project_id: "proj-b",
    domain: "docs.example.org",
    url: "https://docs.example.org",
    verified: false,
    verification_method: null,
  },
];

const SAMPLE_SCANS: ScanRunItem[] = [
  {
    id: "scan-3",
    project_id: "proj-a",
    target_id: "t-1",
    mode: "public",
    state: "completed",
    coverage_pct: 84,
    risk_score: 78,
    formula_version: "1.0.0",
    category_scores: { security: 72, performance: 88 },
    created_at: new Date(NOW_MS - 1 * 86400_000).toISOString(),
  },
  {
    id: "scan-2",
    project_id: "proj-a",
    target_id: "t-1",
    mode: "public",
    state: "completed",
    coverage_pct: 80,
    risk_score: 70,
    formula_version: "1.0.0",
    created_at: new Date(NOW_MS - 10 * 86400_000).toISOString(),
  },
  {
    id: "scan-old",
    project_id: "proj-b",
    target_id: "t-2",
    mode: "public",
    state: "completed",
    coverage_pct: 60,
    risk_score: 52,
    formula_version: "0.9.0",
    created_at: new Date(NOW_MS - 45 * 86400_000).toISOString(),
  },
];

const SAMPLE_FINDINGS: FindingItem[] = [
  {
    id: "f-1",
    project_id: "proj-a",
    engine: "http_headers",
    rule_id: "HDR-003",
    category: "security",
    title: "Missing Strict-Transport-Security header",
    severity: "high",
    verification: "confirmed",
    status: "new",
    affected_asset: "https://app.example.com/",
    created_at: new Date(NOW_MS - 1 * 86400_000).toISOString(),
  },
  {
    id: "f-2",
    project_id: "proj-a",
    engine: "zap_nuclei",
    rule_id: "NUC-001",
    category: "security",
    title: "Optional Nuclei checks skipped",
    severity: "informational",
    verification: "not_tested",
    status: "triaged",
    affected_asset: "https://app.example.com/",
    created_at: new Date(NOW_MS - 2 * 86400_000).toISOString(),
  },
  {
    id: "f-3",
    project_id: "proj-b",
    engine: "axe",
    rule_id: "A11Y-001",
    category: "accessibility",
    title: "Low contrast button label",
    severity: "critical",
    verification: "likely",
    status: "resolved",
    affected_asset: "https://docs.example.org/",
    created_at: new Date(NOW_MS - 40 * 86400_000).toISOString(),
  },
];

describe("dashboard-overview selectors", () => {
  it("filters scans, findings, and targets by time window and project", () => {
    const scoped = filterOverviewData(
      { scans: SAMPLE_SCANS, findings: SAMPLE_FINDINGS, targets: SAMPLE_TARGETS },
      { timeWindow: "30d", projectId: "proj-a" },
      NOW_MS
    );

    expect(scoped.scans.map((s) => s.id)).toEqual(["scan-3", "scan-2"]);
    expect(scoped.findings.map((f) => f.id)).toEqual(["f-1", "f-2"]);
    expect(scoped.targets.map((t) => t.id)).toEqual(["t-1"]);
  });

  it("computes overview KPIs while keeping Not tested separate and posture delta accurate", () => {
    const kpis = computeOverviewKpis(SAMPLE_SCANS.slice(0, 2), SAMPLE_FINDINGS, SAMPLE_TARGETS);

    expect(kpis.avgPosture).toBe(74);
    expect(kpis.postureDelta).toBe(8);
    expect(kpis.avgCoverage).toBe(82);
    expect(kpis.openFindingsCount).toBe(2);
    expect(kpis.resolvedFindingsCount).toBe(1);
    expect(kpis.highCount).toBe(1);
    expect(kpis.criticalCount).toBe(0);
    expect(kpis.notTestedCount).toBe(1);
    expect(kpis.verifiedTargetsCount).toBe(1);
    expect(kpis.totalTargetsCount).toBe(2);
  });

  it("builds chronological trajectory only for matching formula_version runs", () => {
    const series = buildTrajectorySeries(SAMPLE_SCANS, SAMPLE_TARGETS);

    expect(series.formulaVersion).toBe("1.0.0");
    expect(series.points.map((p) => p.id)).toEqual(["scan-2", "scan-3"]);
    expect(series.points[0].targetDomain).toBe("app.example.com");
    expect(series.hasCoverageSeries).toBe(true);
    expect(series.posturePolyline.split(" ")).toHaveLength(2);
  });

  it("computes severity and verification distributions across open findings", () => {
    const sev = computeSeverityDistribution(SAMPLE_FINDINGS);
    const ver = computeVerificationBreakdown(SAMPLE_FINDINGS);

    expect(sev.find((s) => s.key === "high")?.count).toBe(1);
    expect(sev.find((s) => s.key === "critical")?.count).toBe(0);
    expect(ver.find((v) => v.key === "confirmed")?.count).toBe(1);
    expect(ver.find((v) => v.key === "not_tested")?.count).toBe(1);
  });

  it("aggregates category health from weights, findings, and latest scan category_scores", () => {
    const health = computeCategoryHealth(SAMPLE_SCANS, SAMPLE_FINDINGS);
    const security = health.find((c) => c.key === "security");
    const perf = health.find((c) => c.key === "performance");

    expect(security?.openCount).toBe(2);
    expect(security?.latestScore).toBe(72);
    expect(perf?.latestScore).toBe(88);
    expect(health).toHaveLength(8);
  });

  it("filters priority findings by quick filter and ranks critical before high", () => {
    const extra: FindingItem = {
      ...SAMPLE_FINDINGS[0],
      id: "f-crit",
      severity: "critical",
      verification: "potential",
    };
    const allOpen = filterPriorityFindings([SAMPLE_FINDINGS[0], SAMPLE_FINDINGS[1], extra], "all_open");
    const confirmedOnly = filterPriorityFindings([SAMPLE_FINDINGS[0], extra], "confirmed");
    const needsReview = filterPriorityFindings([SAMPLE_FINDINGS[0], extra], "needs_review");

    expect(allOpen[0].id).toBe("f-crit");
    expect(confirmedOnly.map((f) => f.id)).toEqual(["f-1"]);
    expect(needsReview.map((f) => f.id)).toEqual(["f-crit"]);
  });

  it("identifies newest active non-terminal scan", () => {
    const active = findActiveScan([
      ...SAMPLE_SCANS,
      {
        id: "scan-live",
        target_id: "t-1",
        mode: "public",
        state: "scanning",
        coverage_pct: null,
        risk_score: null,
        created_at: new Date(NOW_MS).toISOString(),
      },
    ]);

    expect(active?.id).toBe("scan-live");
    expect(findActiveScan(SAMPLE_SCANS)).toBeNull();
  });
});
