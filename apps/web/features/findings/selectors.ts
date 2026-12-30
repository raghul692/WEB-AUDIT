export interface FindingMetricRow {
  severity: string;
  verification: string;
  status: string;
}

export interface DistributionSegment {
  key: string;
  label: string;
  count: number;
  pct: number;
  barClass: string;
  dotClass: string;
}

export interface FindingsSummaryStats {
  total: number;
  criticalHigh: number;
  confirmed: number;
  needsTriage: number;
  suppressed: number;
  severitySegments: DistributionSegment[];
  verificationSegments: DistributionSegment[];
}

const TRIAGE_SET = new Set(["new", "triaged", "accepted", "reopened", "open"]);
const SUPPRESSED_SET = new Set(["accepted_risk", "false_positive"]);

const SEVERITY_SPECS: ReadonlyArray<{
  key: string;
  label: string;
  barClass: string;
  dotClass: string;
}> = [
  { key: "critical", label: "Critical", barClass: "bg-status-critical-fg", dotClass: "bg-status-critical-fg" },
  { key: "high", label: "High", barClass: "bg-accent", dotClass: "bg-accent" },
  { key: "medium", label: "Medium", barClass: "bg-status-medium-fg", dotClass: "bg-status-medium-fg" },
  { key: "low", label: "Low", barClass: "bg-ink-secondary", dotClass: "bg-ink-secondary" },
  { key: "informational", label: "Info", barClass: "bg-ink-muted", dotClass: "bg-ink-muted" },
];

const VERIFICATION_SPECS: ReadonlyArray<{
  key: string;
  label: string;
  barClass: string;
  dotClass: string;
}> = [
  { key: "confirmed", label: "Confirmed", barClass: "bg-status-verified-fg", dotClass: "bg-status-verified-fg" },
  { key: "likely", label: "Likely", barClass: "bg-status-low-fg", dotClass: "bg-status-low-fg" },
  { key: "potential", label: "Potential", barClass: "bg-status-medium-fg", dotClass: "bg-status-medium-fg" },
  { key: "not_tested", label: "Untested", barClass: "bg-ink-muted", dotClass: "bg-ink-muted" },
];

function normalizeVerificationBucket(value: string): string {
  const lower = (value || "").toLowerCase();
  if (lower === "confirmed") return "confirmed";
  if (lower === "likely" || lower === "heuristic") return "likely";
  if (lower === "potential" || lower === "unverified") return "potential";
  return "not_tested";
}

function buildSegments(
  counts: ReadonlyMap<string, number>,
  total: number,
  specs: ReadonlyArray<{ key: string; label: string; barClass: string; dotClass: string }>
): DistributionSegment[] {
  return specs.map((spec) => {
    const count = counts.get(spec.key) ?? 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return {
      key: spec.key,
      label: spec.label,
      count,
      pct,
      barClass: spec.barClass,
      dotClass: spec.dotClass,
    };
  });
}

export function computeFindingsMetrics(rows: ReadonlyArray<FindingMetricRow>): FindingsSummaryStats {
  const sevCounts = new Map<string, number>();
  const verCounts = new Map<string, number>();
  let criticalHigh = 0;
  let confirmed = 0;
  let needsTriage = 0;
  let suppressed = 0;

  for (const row of rows) {
    sevCounts.set(row.severity, (sevCounts.get(row.severity) ?? 0) + 1);
    const verKey = normalizeVerificationBucket(row.verification);
    verCounts.set(verKey, (verCounts.get(verKey) ?? 0) + 1);
    if (row.severity === "critical" || row.severity === "high") criticalHigh += 1;
    if (row.verification === "confirmed") confirmed += 1;
    if (TRIAGE_SET.has(row.status)) needsTriage += 1;
    if (SUPPRESSED_SET.has(row.status)) suppressed += 1;
  }

  return {
    total: rows.length,
    criticalHigh,
    confirmed,
    needsTriage,
    suppressed,
    severitySegments: buildSegments(sevCounts, rows.length, SEVERITY_SPECS),
    verificationSegments: buildSegments(verCounts, rows.length, VERIFICATION_SPECS),
  };
}
