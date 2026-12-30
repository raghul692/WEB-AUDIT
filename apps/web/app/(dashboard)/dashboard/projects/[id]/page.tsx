"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, Play } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateShort, formatScanStatus, normalizeList } from "@/lib/api-utils";
import { CATEGORY_WEIGHTS } from "@/lib/scoring";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { CoverageMeter } from "@/components/coverage-meter";
import { SeverityBadge } from "@/components/severity-badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ScoreGauge } from "@/components/ui/score-gauge";
import { WorkbenchSplitSkeleton } from "@/components/ui/skeleton";

interface ProjectDetail {
  id: string;
  name: string;
  slug: string;
  description?: string;
  status: string;
}

interface TargetItem {
  id: string;
  domain: string;
  verified: boolean;
  environment: string;
}

interface ScanItem {
  id: string;
  mode: string;
  state: string;
  risk_score: number | null;
  coverage_pct: number | null;
  formula_version?: string;
  created_at: string;
}

interface FindingItem {
  id: string;
  rule_id: string;
  category: string;
  severity: string;
  status: string;
  title: string;
  affected_asset: string;
}

export default function ProjectOverviewPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [scans, setScans] = useState<ScanItem[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadProject = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");

      const [pRes, tRes, sRes, fRes] = await Promise.allSettled([
        apiJson<ProjectDetail>(`/api/v1/projects/${projectId}`),
        apiJson<unknown>(`/api/v1/targets?project_id=${projectId}`),
        apiJson<unknown>(`/api/v1/projects/${projectId}/scans`),
        apiJson<unknown>(`/api/v1/projects/${projectId}/findings`),
      ]);

      let anyFailed = false;
      if (pRes.status === "fulfilled") setProject(pRes.value);
      else anyFailed = true;

      if (tRes.status === "fulfilled") {
        try { setTargets(normalizeList<TargetItem>(tRes.value)); } catch { anyFailed = true; }
      } else anyFailed = true;

      if (sRes.status === "fulfilled") {
        try { setScans(normalizeList<ScanItem>(sRes.value)); } catch { anyFailed = true; }
      } else anyFailed = true;

      if (fRes.status === "fulfilled") {
        try { setFindings(normalizeList<FindingItem>(fRes.value)); } catch { anyFailed = true; }
      } else anyFailed = true;

      if (anyFailed) {
        const reason = pRes.status === "rejected" ? pRes.reason : null;
        setError(
          pRes.status === "rejected"
            ? reason instanceof Error
              ? reason.message
              : "Failed to load project."
            : "Some project widgets could not be loaded. Showing available data."
        );
      } else {
        setSyncedAt(new Date().toISOString());
      }

      setLoading(false);
      setRefreshing(false);
    },
    [projectId]
  );

  useEffect(() => {
    void loadProject(false);
  }, [loadProject]);

  const latestScored = scans.find((s) => typeof s.risk_score === "number");
  const latestCovered = scans.find((s) => typeof s.coverage_pct === "number");
  const openFindings = findings.filter(
    (f) => !["resolved", "false_positive"].includes(f.status)
  );

  const subnav = buildProjectSubnav(projectId, {
    targets: targets.length,
    scans: scans.length,
    findings: openFindings.length,
  });

  const subtitle = targets[0]?.domain
    ? `${targets[0].domain} · ${targets.some((t) => t.verified) ? "Verified domain present" : "Public mode only"}`
    : project?.description || "Isolated target origins, scope rules, and findings.";

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref="/dashboard/projects"
          backLabel="All projects"
          title={project?.name || "Project Overview"}
          subtitle={subtitle}
          badge={project?.status || "Project"}
          syncedAt={syncedAt}
          refreshing={refreshing}
          onRefresh={() => void loadProject(true)}
          actions={
            <>
              <Link
                href="/dashboard/reports"
                className="h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
              >
                Latest report
              </Link>
              <Link
                href={
                  targets[0]
                    ? `/dashboard/scan-setup?target_id=${targets[0].id}`
                    : "/dashboard/scan-setup"
                }
                className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center gap-1.5 transition-colors duration-quick"
              >
                <Play className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>New scan</span>
              </Link>
            </>
          }
        />

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadProject(false)}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <WorkbenchSplitSkeleton />
      ) : (
        <>
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ScoreGauge
              score={latestScored?.risk_score}
              formulaVersion={latestScored?.formula_version || "1.0.0"}
            />
            <CoverageMeter
              coveragePct={latestCovered?.coverage_pct}
            />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rounded-inner bg-sheet border border-subtle p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-subtle">
                <div>
                  <h2 className="font-display text-base font-semibold text-ink-primary">
                    Control Domain Breakdown
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Open findings weighted across all 8 audit domains
                  </p>
                </div>
                {scans[0] && (
                  <Link
                    href={`/dashboard/scan/${scans[0].id}/engines`}
                    className="text-xs font-medium text-accent hover:underline shrink-0"
                  >
                    Inspect engines →
                  </Link>
                )}
              </div>

              <div className="space-y-3">
                {CATEGORY_WEIGHTS.map((cat) => {
                  const catOpen = openFindings.filter(
                    (f) => (f.category || "security") === cat.key
                  );
                  const hasCrit = catOpen.some((f) => f.severity === "critical");
                  const pct = catOpen.length > 0 ? Math.min(100, catOpen.length * 20) : 0;
                  return (
                    <Link
                      key={cat.key}
                      href={`/dashboard/projects/${projectId}/findings`}
                      className="block rounded-tag px-2 py-1.5 -mx-2 hover:bg-elevated transition-colors duration-quick"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-ink-primary">
                          {cat.label}{" "}
                          <span className="font-mono text-[11px] text-ink-muted">
                            {cat.weightPct}%
                          </span>
                        </span>
                        <span className="font-mono text-ink-secondary tabular-nums">
                          {catOpen.length} open
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-code overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            hasCrit
                              ? "bg-status-critical-fg"
                              : catOpen.length > 0
                              ? "bg-status-high-fg"
                              : "bg-status-verified-fg"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-subtle">
                  <h2 className="font-display text-sm font-semibold text-ink-primary tabular-nums">
                    Top open findings ({openFindings.length})
                  </h2>
                  <Link
                    href={`/dashboard/projects/${projectId}/findings`}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    View all
                  </Link>
                </div>
                <div className="divide-y divide-subtle">
                  {openFindings.slice(0, 5).map((f) => (
                    <Link
                      key={f.id}
                      href={`/dashboard/findings/${f.id}`}
                      className="py-2.5 px-1.5 -mx-1.5 flex items-center justify-between gap-3 hover:bg-elevated rounded-tag transition-colors duration-quick"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink-primary truncate">{f.title}</div>
                        <div className="font-mono text-[11px] text-ink-muted truncate">{f.rule_id}</div>
                      </div>
                      <SeverityBadge severity={f.severity} />
                    </Link>
                  ))}
                  {openFindings.length === 0 && (
                    <div className="py-4 text-xs text-ink-muted">No open findings.</div>
                  )}
                </div>
              </div>

              <div className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-subtle">
                  <h2 className="font-display text-sm font-semibold text-ink-primary">
                    Recent scans
                  </h2>
                  <Link
                    href={`/dashboard/projects/${projectId}/scans`}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    All runs
                  </Link>
                </div>
                <div className="divide-y divide-subtle">
                  {scans.slice(0, 4).map((s) => (
                    <Link
                      key={s.id}
                      href={`/dashboard/scan/${s.id}`}
                      className="py-2.5 px-1.5 -mx-1.5 flex items-center justify-between gap-3 hover:bg-elevated rounded-tag text-xs transition-colors duration-quick"
                    >
                      <div className="min-w-0">
                        <div className="text-ink-primary font-medium truncate">
                          <span className="font-mono">{s.id.slice(0, 8)}</span> · {s.mode}
                        </div>
                        <div className="text-ink-muted tabular-nums">
                          {formatScanStatus(s.state)} · {formatDateShort(s.created_at)}
                        </div>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                    </Link>
                  ))}
                  {scans.length === 0 && (
                    <div className="py-4 text-xs text-ink-muted">No scans run yet.</div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
