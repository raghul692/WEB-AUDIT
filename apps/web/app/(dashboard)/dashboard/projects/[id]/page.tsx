"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiJson } from "@/lib/api-client";
import { formatScanStatus, normalizeList } from "@/lib/api-utils";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { SeverityBadge } from "@/components/severity-badge";
import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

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
  const [error, setError] = useState("");

  const loadProject = useCallback(async () => {
    setLoading(true);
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
          ? reason instanceof Error ? reason.message : "Failed to load project."
          : "Some project widgets could not be loaded. Showing available data."
      );
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const latestScored = scans.find((s) => typeof s.risk_score === "number");
  const latestCovered = scans.find((s) => typeof s.coverage_pct === "number");
  const openFindings = findings.filter(
    (f) => !["resolved", "false_positive"].includes(f.status)
  );

  const categoryBreakdown = Array.from(
    openFindings.reduce((acc, f) => {
      const cat = f.category || "security";
      const cur = acc.get(cat) || { count: 0, highest: f.severity };
      cur.count += 1;
      acc.set(cat, cur);
      return acc;
    }, new Map<string, { count: number; highest: string }>())
  );

  const subnav = buildProjectSubnav(projectId, {
    targets: targets.length,
    scans: scans.length,
    findings: openFindings.length,
  });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/dashboard/projects"
                className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary"
              >
                ← Projects
              </Link>
              <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-muted">
                Project-scoped
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
              {project?.name || "Project Overview"}
            </h1>
            <p className="text-xs text-ink-secondary mt-0.5">
              {targets[0]?.domain ? (
                <>
                  <span className="font-mono text-ink-primary">{targets[0].domain}</span> ·{" "}
                </>
              ) : null}
              {targets.some((t) => t.verified) ? "Verified domain present" : "Public mode only"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard/reports"
              className="h-9 min-h-11 sm:min-h-9 px-3 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
            >
              Latest report
            </Link>
            <Link
              href="/dashboard/scan-setup"
              className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center transition-colors duration-quick"
            >
              New scan
            </Link>
          </div>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadProject()}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : (
        <>
          <section className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="lg:pr-5 lg:border-r lg:border-subtle">
              <div className="section-label">Security Posture Index</div>
              <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
                {typeof latestScored?.risk_score === "number"
                  ? `${latestScored.risk_score.toFixed(1)} / 100`
                  : "N/A"}
              </div>
              <div className="text-xs text-ink-secondary">0–100 · higher is healthier</div>
            </div>
            <div className="lg:pr-5 lg:border-r lg:border-subtle">
              <div className="section-label">Engine coverage</div>
              <div className="text-xl font-semibold text-accent mt-1 tabular-nums">
                {typeof latestCovered?.coverage_pct === "number"
                  ? `${latestCovered.coverage_pct.toFixed(1)}%`
                  : "N/A"}
              </div>
              <div className="text-xs text-ink-secondary">Applicable engines completed</div>
            </div>
            <div className="lg:pr-5 lg:border-r lg:border-subtle">
              <div className="section-label">Verified targets</div>
              <div className="text-xl font-semibold text-status-verified-fg mt-1 tabular-nums">
                {targets.filter((t) => t.verified).length} / {targets.length}
              </div>
              <div className="text-xs text-ink-secondary">Deep audit eligibility</div>
            </div>
            <div>
              <div className="section-label">Open findings</div>
              <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
                {openFindings.length}
              </div>
              <div className="text-xs text-ink-secondary tabular-nums">
                Across {scans.length} scan runs
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink-primary">
                  Category posture breakdown
                </h2>
                {scans[0] && (
                  <Link
                    href={`/dashboard/scan/${scans[0].id}/engines`}
                    className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
                  >
                    Inspect engines →
                  </Link>
                )}
              </div>

              <div className="rounded-inner border border-subtle bg-sheet overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-subtle text-xs text-ink-muted">
                      <th className="py-2.5 px-4 font-medium">Category</th>
                      <th className="py-2.5 px-4 font-medium">Open findings</th>
                      <th className="py-2.5 px-4 font-medium text-right">Highest severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle text-sm">
                    {categoryBreakdown.length > 0 ? (
                      categoryBreakdown.map(([cat, info]) => (
                        <tr key={cat}>
                          <td className="py-2.5 px-4 text-ink-primary capitalize">{cat}</td>
                          <td className="py-2.5 px-4 text-ink-secondary tabular-nums">
                            {info.count}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <SeverityBadge severity={info.highest} />
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={3} className="py-6 px-4 text-center text-ink-muted">
                          No open findings for this project yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div>
                <div className="flex items-center justify-between pb-2.5 border-b border-subtle">
                  <h2 className="text-base font-semibold text-ink-primary tabular-nums">
                    Top open findings ({openFindings.length})
                  </h2>
                  <Link
                    href={`/dashboard/projects/${projectId}/findings`}
                    className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
                  >
                    View all
                  </Link>
                </div>
                <div className="divide-y divide-subtle">
                  {openFindings.slice(0, 5).map((f) => (
                    <Link
                      key={f.id}
                      href={`/dashboard/findings/${f.id}`}
                      className="py-2.5 px-1.5 flex items-center justify-between gap-3 hover:bg-elevated rounded-tag transition-colors duration-quick"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-ink-primary truncate">{f.title}</div>
                        <div className="font-mono text-xs text-ink-muted truncate">{f.rule_id}</div>
                      </div>
                      <SeverityBadge severity={f.severity} />
                    </Link>
                  ))}
                  {openFindings.length === 0 && (
                    <div className="py-4 text-xs text-ink-muted">No open findings.</div>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between pb-2.5 border-b border-subtle">
                  <h2 className="text-base font-semibold text-ink-primary">Recent scans</h2>
                  <Link
                    href={`/dashboard/projects/${projectId}/scans`}
                    className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
                  >
                    All runs
                  </Link>
                </div>
                <div className="divide-y divide-subtle">
                  {scans.slice(0, 4).map((s) => (
                    <Link
                      key={s.id}
                      href={`/dashboard/scan/${s.id}`}
                      className="py-2.5 px-1.5 flex items-center justify-between gap-3 hover:bg-elevated rounded-tag text-sm transition-colors duration-quick"
                    >
                      <span className="text-ink-primary">
                        <span className="font-mono">{s.id.slice(0, 8)}</span> · {s.mode}
                      </span>
                      <span className="text-xs text-ink-secondary">
                        {formatScanStatus(s.state)}
                      </span>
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
