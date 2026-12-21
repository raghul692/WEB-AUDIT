"use client";

import React, { Suspense, useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Globe, ShieldAlert } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import {
  formatDateShort,
  formatDnsMethod,
  formatScanStatus,
  normalizeList,
  pluralize,
} from "@/lib/api-utils";
import { quickUrlSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { SeverityGlyph } from "@/components/severity-badge";
import { TableRowsSkeleton, TelemetryCardSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface ScanRunItem {
  id: string;
  target_id: string;
  mode: string;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
  formula_version: string;
  created_at: string;
}

interface FindingItem {
  id: string;
  rule_id: string;
  title: string;
  severity: string;
  verification: string;
  status: string;
  affected_asset: string;
  created_at?: string;
}

interface TargetItem {
  id: string;
  project_id: string;
  domain: string;
  url: string;
  verified: boolean;
  verification_method?: string;
}

const SEVERITY_RANK: Readonly<Record<string, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  informational: 4,
};

const SEVERITY_ICON_COLOR: Readonly<Record<string, string>> = {
  critical: "text-status-critical-fg",
  high: "text-status-high-fg",
  medium: "text-status-medium-fg",
  low: "text-status-low-fg",
  informational: "text-ink-muted",
};

function computeAverage(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((acc, value) => acc + value, 0) / values.length;
}

function getCompatibleScoredScans(scans: readonly ScanRunItem[]): ScanRunItem[] {
  const scored = scans.filter((s) => typeof s.risk_score === "number");
  if (scored.length === 0) return [];
  const latestVersion = scored[0].formula_version || "1.0.0";
  return scored
    .filter((s) => (s.formula_version || "1.0.0") === latestVersion)
    .slice()
    .reverse();
}

function buildSparklinePoints(scans: readonly ScanRunItem[]): {
  points: { id: string; x: number; y: number; score: number; dateLabel: string }[];
  polyline: string;
  minScore: number;
  maxScore: number;
} {
  if (scans.length < 2) {
    return { points: [], polyline: "", minScore: 0, maxScore: 100 };
  }
  const scores = scans.map((s) => Math.max(0, Math.min(100, s.risk_score ?? 0)));
  const rawMin = Math.min(...scores);
  const rawMax = Math.max(...scores);
  const pad = Math.max(5, Math.round((rawMax - rawMin) * 0.25));
  const domainMin = Math.max(0, rawMin - pad);
  const domainMax = Math.min(100, rawMax + pad);
  const span = Math.max(10, domainMax - domainMin);

  const points = scans.map((scan, index) => {
    const score = scores[index];
    const x = 8 + (index / (scans.length - 1)) * 204;
    const y = 46 - ((score - domainMin) / span) * 36;
    return { id: scan.id, x, y, score, dateLabel: formatDateShort(scan.created_at) };
  });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return { points, polyline, minScore: Math.round(domainMin), maxScore: Math.round(domainMax) };
}

function formatStateLabel(raw: string): string {
  return raw.replace(/_/g, " ");
}

function DashboardCommandCenterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const quickUrlId = useId();
  const quickAuthId = useId();

  const [quickUrl, setQuickUrl] = useState("");
  const [quickAuth, setQuickAuth] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [launching, setLaunching] = useState(false);

  const [scans, setScans] = useState<ScanRunItem[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [widgetWarnings, setWidgetWarnings] = useState<string[]>([]);
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const paramUrl = searchParams.get("quick_url");
    const storedUrl =
      typeof window !== "undefined" ? window.sessionStorage.getItem("wa_pending_quick_url") : null;
    if (paramUrl) setQuickUrl(paramUrl);
    else if (storedUrl) setQuickUrl(storedUrl);
  }, [searchParams]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    const [scanRes, findingRes, targetRes] = await Promise.allSettled([
      apiJson<unknown>("/api/v1/scans?limit=15"),
      apiJson<unknown>("/api/v1/findings?limit=50"),
      apiJson<unknown>("/api/v1/targets?limit=25"),
    ]);

    const warnings: string[] = [];
    let okCount = 0;

    if (scanRes.status === "fulfilled") {
      try { setScans(normalizeList<ScanRunItem>(scanRes.value)); okCount += 1; } catch { warnings.push("Scans response malformed."); }
    } else {
      warnings.push("Recent scans unavailable.");
    }

    if (findingRes.status === "fulfilled") {
      try { setFindings(normalizeList<FindingItem>(findingRes.value)); okCount += 1; } catch { warnings.push("Findings response malformed."); }
    } else {
      warnings.push("Findings summary unavailable.");
    }

    if (targetRes.status === "fulfilled") {
      try { setTargets(normalizeList<TargetItem>(targetRes.value)); okCount += 1; } catch { warnings.push("Targets response malformed."); }
    } else {
      warnings.push("Target inventory unavailable.");
    }

    setWidgetWarnings(okCount > 0 ? warnings : []);
    if (okCount === 0) {
      const firstReason = scanRes.status === "rejected" ? scanRes.reason : null;
      setError(firstReason instanceof Error ? firstReason.message : "Failed to load workspace telemetry.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  async function handleQuickStart(e: React.FormEvent) {
    e.preventDefault();
    setQuickError("");
    const parsed = quickUrlSchema.safeParse({ url: quickUrl });
    if (!parsed.success) {
      setQuickError(parsed.error.errors[0]?.message || "Enter a valid website URL.");
      return;
    }
    if (!quickAuth) {
      setQuickError("Confirm ownership or permission before launching a scan.");
      return;
    }

    setLaunching(true);
    try {
      const res = await apiJson<{ scan_id: string }>("/api/v1/scans/quick-start", {
        method: "POST",
        headers: { "Idempotency-Key": `quick-${Date.now()}` },
        body: JSON.stringify({
          url: parsed.data.url,
          mode: "public",
          confirmation: { authorized: true },
        }),
      });
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("wa_pending_quick_url");
      }
      router.push(`/dashboard/scan/${res.scan_id}`);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : "Quick audit failed.");
    } finally {
      setLaunching(false);
    }
  }

  const openFindings = findings.filter((f) => !["resolved", "false_positive"].includes(f.status));
  const critCount = openFindings.filter((f) => f.severity === "critical").length;
  const highCount = openFindings.filter((f) => f.severity === "high").length;
  const medCount = openFindings.filter((f) => f.severity === "medium").length;
  const notTestedCount = findings.filter((f) => f.verification === "not_tested").length;

  const scoredScans = scans.filter((s) => typeof s.risk_score === "number");
  const coveredScans = scans.filter((s) => typeof s.coverage_pct === "number");
  const avgScore = computeAverage(scoredScans.map((s) => s.risk_score as number));
  const avgCoverage = computeAverage(coveredScans.map((s) => s.coverage_pct as number));
  const verifiedTargets = targets.filter((t) => t.verified);

  const compatibleScored = getCompatibleScoredScans(scans);
  const sparkline = buildSparklinePoints(compatibleScored);

  const priorityIssues = [...openFindings]
    .sort((a, b) => (SEVERITY_RANK[a.severity] ?? 5) - (SEVERITY_RANK[b.severity] ?? 5))
    .slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">Overview</h1>
          <p className="text-sm text-ink-secondary mt-1 max-w-prose">
            Workspace security posture, active scans, and priority issues across your verified domains.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/targets"
            className="inline-flex items-center justify-center h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick"
          >
            Verify domain
          </Link>
          <Link
            href="/dashboard/scan-setup"
            className="inline-flex items-center justify-center h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover transition-colors duration-quick"
          >
            New scan
          </Link>
        </div>
      </section>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadWorkspace()}>
            Retry
          </Button>
        </div>
      )}

      {widgetWarnings.length > 0 && !error && (
        <div role="status" className="rounded-control bg-elevated border border-subtle px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
          <span>Partial load: {widgetWarnings.join(" ")}</span>
          <button type="button" onClick={() => void loadWorkspace()} className="text-accent hover:underline font-medium">
            Retry widgets
          </button>
        </div>
      )}

      {/* Hairline Posture Band */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <TelemetryCardSkeleton />
          <TelemetryCardSkeleton />
          <TelemetryCardSkeleton />
          <TelemetryCardSkeleton />
        </div>
      ) : (
        <section
          aria-label="Workspace posture"
          className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-start"
        >
          <div className="lg:pr-5 lg:border-r lg:border-subtle space-y-0.5">
            <span className="section-label block">Security Posture Index</span>
            <div className="text-xl font-semibold text-ink-primary tabular-nums">
              {avgScore !== null ? `${avgScore.toFixed(0)} / 100` : "N/A"}
            </div>
            <span className="text-xs text-ink-secondary block">
              0–100 · higher is healthier
              {scoredScans.length > 0 ? ` · v${scoredScans[0].formula_version || "1.0.0"}` : ""}
            </span>
          </div>

          <div className="lg:pr-5 lg:border-r lg:border-subtle space-y-0.5">
            <span className="section-label block">Audit coverage</span>
            <div className="text-xl font-semibold text-ink-primary tabular-nums">
              {avgCoverage !== null ? `${avgCoverage.toFixed(0)}%` : "N/A"}
            </div>
            <span className="text-xs text-ink-secondary block">
              {notTestedCount > 0
                ? `${pluralize(notTestedCount, "check")} marked Not tested`
                : "Tracked separately from score"}
            </span>
          </div>

          <div className="lg:pr-5 lg:border-r lg:border-subtle space-y-0.5">
            <span className="section-label block">Open issues</span>
            <div className="text-xl font-semibold text-ink-primary tabular-nums">
              {openFindings.length}
            </div>
            <span className="text-xs text-ink-secondary tabular-nums block">
              {critCount} critical · {highCount} high · {medCount} medium
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="section-label">Posture trend</span>
              <Link
                href="/dashboard/analytics"
                className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
              >
                Analytics →
              </Link>
            </div>
            {sparkline.points.length >= 2 ? (
              <div className="space-y-1.5">
                <svg
                  width="220"
                  height="56"
                  viewBox="0 0 220 56"
                  fill="none"
                  role="img"
                  aria-label={`Security Posture Index trend across ${sparkline.points.length} compatible scans from ${sparkline.points[0].score.toFixed(0)} to ${sparkline.points[sparkline.points.length - 1].score.toFixed(0)}`}
                  className="w-full max-w-xs"
                >
                  <line x1="8" y1="10" x2="212" y2="10" className="stroke-subtle" strokeDasharray="2 3" />
                  <line x1="8" y1="46" x2="212" y2="46" className="stroke-subtle" />
                  <polyline
                    points={sparkline.polyline}
                    className="stroke-accent"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    fill="none"
                  />
                  {sparkline.points.map((pt) => (
                    <circle key={pt.id} cx={pt.x} cy={pt.y} r="3" className="fill-accent">
                      <title>
                        {pt.dateLabel}: {pt.score.toFixed(0)} / 100
                      </title>
                    </circle>
                  ))}
                </svg>
                <div className="flex items-center justify-between text-[11px] text-ink-muted tabular-nums max-w-xs">
                  <span>{sparkline.points[0].score.toFixed(0)} ({sparkline.points[0].dateLabel})</span>
                  <button
                    type="button"
                    onClick={() => setShowTrendTable((v) => !v)}
                    className="min-h-[24px] inline-flex items-center px-1 text-accent hover:underline"
                  >
                    {showTrendTable ? "Hide table" : "View data"}
                  </button>
                  <span>{sparkline.points[sparkline.points.length - 1].score.toFixed(0)} latest</span>
                </div>
                {showTrendTable && (
                  <table className="w-full text-[11px] tabular-nums border border-subtle rounded bg-code mt-1">
                    <thead>
                      <tr className="border-b border-subtle text-ink-muted">
                        <th className="py-1 px-2 text-left">Date</th>
                        <th className="py-1 px-2 text-right">Posture</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-subtle">
                      {sparkline.points.map((pt) => (
                        <tr key={pt.id}>
                          <td className="py-1 px-2 text-ink-secondary">{pt.dateLabel}</td>
                          <td className="py-1 px-2 text-right font-mono text-ink-primary">{pt.score.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <p className="text-xs text-ink-muted py-1">
                Run at least 2 compatible scans to view trend
              </p>
            )}
            <span className="text-xs text-ink-secondary tabular-nums block">
              Across {verifiedTargets.length} verified / {targets.length} total targets
            </span>
          </div>
        </section>
      )}

      {/* Priority Issues & Recent Activity elevated above Quick Audit */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8">
          <div className="flex items-baseline justify-between pb-2.5 border-b border-subtle">
            <h2 className="text-base font-semibold text-ink-primary">Priority issues</h2>
            <Link
              href="/dashboard/findings"
              className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline tabular-nums"
            >
              View all {openFindings.length}
            </Link>
          </div>

          {loading ? (
            <div className="mt-3">
              <TableRowsSkeleton rows={4} />
            </div>
          ) : priorityIssues.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={ShieldAlert}
                title="No open priority issues"
                description="Launch a bounded public audit or connect a verified target to begin finding triage."
                action={
                  <Link
                    href="/dashboard/scan-setup"
                    className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
                  >
                    Configure scan
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-subtle">
              {priorityIssues.map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/findings/${f.id}`}
                  className="py-3 px-2 flex items-center justify-between gap-4 hover:bg-elevated transition-colors duration-quick rounded-tag"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`shrink-0 ${SEVERITY_ICON_COLOR[f.severity] || "text-ink-muted"}`}>
                      <SeverityGlyph severity={f.severity} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink-primary truncate">{f.title}</div>
                      <div className="font-mono text-xs text-ink-muted truncate">
                        {f.rule_id} · {f.affected_asset}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs text-ink-secondary shrink-0 capitalize">
                    {formatStateLabel(f.status)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-7">
          <div>
            <div className="flex items-baseline justify-between pb-2.5 border-b border-subtle">
              <h2 className="text-base font-semibold text-ink-primary">Recent scans</h2>
              <Link
                href="/dashboard/scans"
                className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
              >
                All scans
              </Link>
            </div>
            <div className="divide-y divide-subtle">
              {scans.slice(0, 4).map((s) => (
                <Link
                  key={s.id}
                  href={`/dashboard/scan/${s.id}`}
                  className="py-2.5 px-1.5 flex items-start justify-between gap-3 hover:bg-elevated transition-colors duration-quick rounded-tag"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink-primary truncate">
                      <span className="font-mono">{s.id.slice(0, 8)}</span>
                      {s.mode ? ` · ${s.mode} mode` : ""}
                    </div>
                    <div
                      className={`text-xs mt-0.5 tabular-nums ${
                        s.state === "scanning" || s.state === "queued"
                          ? "text-accent"
                          : "text-ink-secondary"
                      }`}
                    >
                      {formatScanStatus(s.state)}
                      {typeof s.coverage_pct === "number"
                        ? ` · ${s.coverage_pct.toFixed(0)}% coverage`
                        : ""}
                    </div>
                  </div>
                  <span className="text-xs text-ink-muted tabular-nums shrink-0">
                    {formatDateShort(s.created_at)}
                  </span>
                </Link>
              ))}
              {!loading && scans.length === 0 && (
                <div className="py-4 text-xs text-ink-muted">No scan runs dispatched yet.</div>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between pb-2.5 border-b border-subtle">
              <h2 className="text-base font-semibold text-ink-primary">Target domains</h2>
              <Link
                href="/dashboard/targets"
                className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
              >
                Manage
              </Link>
            </div>
            <div className="divide-y divide-subtle">
              {targets.slice(0, 4).map((t) => (
                <Link
                  key={t.id}
                  href={`/dashboard/projects/${t.project_id}/targets`}
                  className="py-2.5 px-1.5 flex items-start justify-between gap-3 hover:bg-elevated transition-colors duration-quick rounded-tag"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-medium text-ink-primary truncate">
                      {t.domain}
                    </div>
                    <div className="text-xs text-ink-secondary mt-0.5">
                      {t.verified
                        ? formatDnsMethod(t.verification_method)
                        : "Public mode only (unverified)"}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      t.verified ? "text-status-verified-fg" : "text-status-medium-fg"
                    }`}
                  >
                    {t.verified ? "Verified" : "Pending"}
                  </span>
                </Link>
              ))}
              {!loading && targets.length === 0 && (
                <div className="py-4 text-xs text-ink-muted">No targets registered yet.</div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Compact Quick Audit Bar (secondary outline action so New scan holds primary focus) */}
      <form
        onSubmit={handleQuickStart}
        className="rounded-inner bg-sheet border border-subtle p-4 space-y-2.5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor={quickUrlId} className="section-label">
            Quick public audit
          </label>
          <span className="text-xs text-ink-muted">
            Up to 100 pages · Profile snapshot depth · Private networks blocked
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 flex items-center gap-2.5 px-3 rounded-control bg-code border border-strong focus-within:border-focus">
            <Globe className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <input
              id={quickUrlId}
              type="text"
              value={quickUrl}
              onChange={(e) => {
                setQuickUrl(e.target.value);
                setQuickError("");
              }}
              placeholder="https://example.com"
              className="w-full h-9 min-h-11 sm:min-h-9 bg-transparent text-sm font-mono text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
            />
          </div>
          <Button type="submit" variant="outline" loading={launching} className="shrink-0">
            <span>Launch Quick Audit</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>

        <label
          htmlFor={quickAuthId}
          className="flex items-start gap-2.5 min-h-[44px] sm:min-h-[28px] py-1 text-xs text-ink-secondary cursor-pointer"
        >
          <input
            id={quickAuthId}
            type="checkbox"
            checked={quickAuth}
            onChange={(e) => {
              setQuickAuth(e.target.checked);
              if (e.target.checked) setQuickError("");
            }}
            className="mt-0.5 h-4 w-4 rounded-tag border border-strong bg-code accent-action shrink-0"
          />
          <span>
            I own this target or have explicit authorization to run a bounded, non-destructive public inspection.
          </span>
        </label>

        {quickError && (
          <div
            className="rounded-control bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
            role="alert"
          >
            {quickError}
          </div>
        )}
      </form>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<TableRowsSkeleton rows={5} />}>
      <DashboardCommandCenterContent />
    </Suspense>
  );
}
