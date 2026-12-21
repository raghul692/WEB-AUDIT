"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api-client";
import { formatDateShort, formatDateUtc, formatEngineName, normalizeList, pluralize } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface ScanRunItem {
  id: string;
  mode: string;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
  formula_version?: string;
  created_at: string;
}

interface FindingItem {
  id: string;
  category: string;
  severity: string;
  status: string;
  verification: string;
}

interface CategoryStats {
  total: number;
  open: number;
  crit: number;
}

function getCategoryBadge(stats: CategoryStats): { label: string; className: string } {
  if (stats.crit > 0) {
    return {
      label: `${stats.crit} Critical`,
      className: "text-status-critical-fg bg-status-critical-bg border-status-critical-border",
    };
  }
  if (stats.open > 0) {
    return {
      label: `${stats.open} Open`,
      className: "text-status-medium-fg bg-status-medium-bg border-status-medium-border",
    };
  }
  if (stats.total < 3) {
    return {
      label: "0 open (limited observations)",
      className: "text-ink-secondary bg-elevated border-subtle",
    };
  }
  return {
    label: "0 open",
    className: "text-status-verified-fg bg-status-verified-bg border-status-verified-border",
  };
}

const CHART_WIDTH = 600;
const CHART_LEFT = 46;
const CHART_RIGHT = 580;
const CHART_TOP = 20;
const CHART_BOTTOM = 140;
const CHART_SPAN_X = CHART_RIGHT - CHART_LEFT;
const CHART_SPAN_Y = CHART_BOTTOM - CHART_TOP;
const Y_TICKS = [0, 50, 100] as const;

export default function AnalyticsPage() {
  const [range, setRange] = useState<"30d" | "90d" | "180d">("90d");
  const [chartView, setChartView] = useState<"chart" | "table">("chart");
  const [scans, setScans] = useState<ScanRunItem[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [s, f] = await Promise.all([
        apiJson<unknown>("/api/v1/scans?limit=50"),
        apiJson<unknown>("/api/v1/findings?limit=100"),
      ]);
      setScans(normalizeList<ScanRunItem>(s));
      setFindings(normalizeList<FindingItem>(f));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load historical posture analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const days = range === "30d" ? 30 : range === "90d" ? 90 : 180;
  const cutoff = Date.now() - days * 86400_000;
  const filteredScans = scans
    .filter((s) => new Date(s.created_at).getTime() >= cutoff)
    .slice()
    .reverse();

  const scored = filteredScans.filter((s) => typeof s.risk_score === "number");
  const firstScore = scored[0]?.risk_score ?? null;
  const lastScore = scored[scored.length - 1]?.risk_score ?? null;
  const delta = firstScore !== null && lastScore !== null ? lastScore - firstScore : null;

  const resolvedCount = findings.filter((f) => f.status === "resolved").length;
  const fixRate = findings.length > 0 ? ((resolvedCount / findings.length) * 100).toFixed(1) : null;
  const covered = filteredScans.filter((s) => typeof s.coverage_pct === "number");
  const meanCov =
    covered.length > 0
      ? (covered.reduce((a, b) => a + (b.coverage_pct || 0), 0) / covered.length).toFixed(1)
      : null;

  const categories = Array.from(
    findings.reduce((map, f) => {
      const cat = f.category || "security";
      const cur = map.get(cat) || { total: 0, open: 0, crit: 0 };
      cur.total += 1;
      if (!["resolved", "false_positive"].includes(f.status)) cur.open += 1;
      if (f.severity === "critical") cur.crit += 1;
      map.set(cat, cur);
      return map;
    }, new Map<string, CategoryStats>())
  );

  const chartPoints = scored.map((s, idx) => {
    const score = Math.max(0, Math.min(100, s.risk_score ?? 0));
    const x = scored.length > 1 ? CHART_LEFT + (idx / (scored.length - 1)) * CHART_SPAN_X : CHART_LEFT + CHART_SPAN_X / 2;
    const y = CHART_BOTTOM - (score / 100) * CHART_SPAN_Y;
    return {
      x,
      y,
      id: s.id,
      score,
      mode: s.mode,
      formulaVersion: s.formula_version || "1.0.0",
      dateShort: formatDateShort(s.created_at),
      dateUtc: formatDateUtc(s.created_at),
    };
  });
  const polylinePoints = chartPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const xAxisLabels =
    chartPoints.length === 0
      ? []
      : chartPoints.length === 1
      ? [chartPoints[0]]
      : chartPoints.length === 2
      ? [chartPoints[0], chartPoints[1]]
      : [chartPoints[0], chartPoints[Math.floor((chartPoints.length - 1) / 2)], chartPoints[chartPoints.length - 1]];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">
            Historical Posture &amp; Remediation Trends
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Compatible run longitudinal tracking and control category coverage across your workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs
            ariaLabel="Analytics time range"
            idPrefix="analytics-range"
            options={[
              { value: "30d" as const, label: "30D" },
              { value: "90d" as const, label: "90D" },
              { value: "180d" as const, label: "180D" },
            ]}
            value={range}
            onChange={setRange}
          />
          <Link
            href="/dashboard/reports"
            className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
          >
            Export Executive Brief
          </Link>
        </div>
      </section>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadAnalytics()}>
            Retry
          </Button>
        </div>
      )}

      <section className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="lg:pr-5 lg:border-r lg:border-subtle">
          <div className="section-label">Net posture delta ({range})</div>
          <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
            {delta !== null ? `${delta >= 0 ? "+" : ""}${delta.toFixed(1)} pts` : "N/A"}
          </div>
          <div className="text-xs text-ink-secondary mt-0.5 tabular-nums">
            {scored.length} scored compatible runs
          </div>
        </div>
        <div className="lg:pr-5 lg:border-r lg:border-subtle">
          <div className="section-label">Verified fix rate</div>
          <div className="text-xl font-semibold text-status-verified-fg mt-1 tabular-nums">
            {fixRate === null ? "N/A" : `${fixRate}%`}
          </div>
          <div className="text-xs text-ink-secondary mt-0.5 tabular-nums">
            {resolvedCount} of {findings.length} findings resolved
          </div>
        </div>
        <div className="lg:pr-5 lg:border-r lg:border-subtle">
          <div className="section-label">Mean applicable coverage</div>
          <div className="text-xl font-semibold text-accent mt-1 tabular-nums">
            {meanCov === null ? "N/A" : `${meanCov}%`}
          </div>
          <div className="text-xs text-ink-secondary mt-0.5">Excludes Not tested checks</div>
        </div>
        <div>
          <div className="section-label">Total runs in window</div>
          <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
            {filteredScans.length}
          </div>
          <div className="text-xs text-ink-secondary mt-0.5">Public + Deep audit runs</div>
        </div>
      </section>

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 rounded-inner bg-sheet border border-subtle p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink-primary">
                  Security Posture Index Trajectory
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  0–100 scale · higher is healthier · Formula {scored[0]?.formula_version || "1.1.0-proposed"}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-ink-muted tabular-nums">{scored.length} runs</span>
                {chartPoints.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setChartView((prev) => (prev === "chart" ? "table" : "chart"))}
                  >
                    {chartView === "chart" ? "Show as table" : "Show as chart"}
                  </Button>
                )}
              </div>
            </div>

            {chartPoints.length === 0 ? (
              <div className="py-12 text-center text-sm text-ink-muted">
                Run at least one scored audit to plot the Security Posture Index trajectory.
              </div>
            ) : chartView === "chart" ? (
              <svg
                viewBox={`0 0 ${CHART_WIDTH} 176`}
                role="img"
                aria-label="Security Posture Index trajectory chart over time"
                className="w-full h-48"
              >
                {Y_TICKS.map((tick) => {
                  const y = CHART_BOTTOM - (tick / 100) * CHART_SPAN_Y;
                  return (
                    <g key={tick}>
                      <line
                        x1={CHART_LEFT}
                        y1={y}
                        x2={CHART_RIGHT}
                        y2={y}
                        className="stroke-subtle"
                        strokeWidth="1"
                      />
                      <text
                        x={CHART_LEFT - 10}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-ink-muted text-xs tabular-nums"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {chartPoints.length > 1 && (
                  <polyline
                    fill="none"
                    className="stroke-accent"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polylinePoints}
                  />
                )}

                {chartPoints.map((pt) => (
                  <circle
                    key={pt.id}
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    className="fill-ink-primary stroke-accent"
                    strokeWidth="1.75"
                  >
                    <title>
                      {pt.dateUtc} · {pt.score.toFixed(1)} / 100
                      {pt.mode ? ` · ${pt.mode} mode` : ""}
                    </title>
                  </circle>
                ))}

                {xAxisLabels.map((pt) => (
                  <text
                    key={`x-${pt.id}`}
                    x={pt.x}
                    y={164}
                    textAnchor="middle"
                    className="fill-ink-muted text-xs tabular-nums"
                  >
                    {pt.dateShort.replace(" UTC", "")}
                  </text>
                ))}
              </svg>
            ) : (
              <div className="rounded-control border border-subtle bg-code overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                      <th className="py-2.5 px-3">Date (UTC)</th>
                      <th className="py-2.5 px-3">Run ID</th>
                      <th className="py-2.5 px-3">Mode</th>
                      <th className="py-2.5 px-3 text-right">Posture Index</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle text-sm">
                    {chartPoints.map((pt) => (
                      <tr key={pt.id}>
                        <td className="py-2.5 px-3 text-xs text-ink-secondary tabular-nums">
                          {pt.dateUtc}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-ink-primary">
                          <Link
                            href={`/dashboard/scan/${pt.id}`}
                            className="hover:text-accent hover:underline"
                          >
                            {pt.id.slice(0, 8)}
                          </Link>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-ink-secondary capitalize">
                          {pt.mode}
                        </td>
                        <td className="py-2.5 px-3 text-right text-sm font-medium text-ink-primary tabular-nums">
                          {pt.score.toFixed(1)} / 100
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="lg:col-span-5 rounded-inner bg-sheet border border-subtle p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink-primary">
                Category Posture Coverage
              </h2>
              <span className="section-label">Live workspace</span>
            </div>

            <div className="divide-y divide-subtle">
              {categories.length > 0 ? (
                categories.map(([cat, stats]) => {
                  const badge = getCategoryBadge(stats);
                  return (
                    <div key={cat} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-ink-primary">{formatEngineName(cat)}</div>
                        <div className="text-xs text-ink-muted tabular-nums">
                          {stats.open} open · {pluralize(stats.total, "observation")}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-tag text-xs font-medium border ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-sm text-ink-muted">
                  No findings recorded across control categories yet.
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
