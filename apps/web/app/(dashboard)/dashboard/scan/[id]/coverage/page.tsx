"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiJson } from "@/lib/api-client";
import {
  CATEGORY_WEIGHTS,
  CURRENT_FORMULA_VERSION,
  computeEngineExecutionCoverage,
  isInsufficientEvidence,
} from "@/lib/scoring";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { CoverageMeter } from "@/components/coverage-meter";
import { PageHeader } from "@/components/ui/page-header";
import { DirectorySkeleton } from "@/components/ui/skeleton";

interface EngineRow {
  engine: string;
  version: string;
  state: string;
  error?: string | null;
}

interface CategoryScoreEntry {
  score: number | null;
  status: "scored" | "insufficient_evidence" | "not_applicable";
  weight: number;
  burden: number;
  completed_applicable: number;
  planned_applicable: number;
  coverage_pct: number | null;
}

interface CoverageApiPayload {
  scan_run_id: string;
  formula_version: string;
  coverage_pct: number | null;
  coverage_status: string;
  completed_applicable: number;
  planned_applicable: number;
  categories: Record<string, CategoryScoreEntry>;
  engines: EngineRow[];
}

const FRONTEND_TO_BACKEND_CATEGORY: Readonly<Record<string, string>> = {
  security: "security",
  reliability: "reliability",
  performance: "performance",
  accessibility: "accessibility",
  seo: "seo",
  frontend_ux: "frontend_ux",
  api: "api",
  privacy_infra: "privacy",
};

function renderCategoryStatusBadge(
  entry: CategoryScoreEntry | undefined,
  minChecksRequired: number,
  scanActive: boolean
) {
  if (scanActive && (!entry || entry.planned_applicable === 0 || entry.status === "not_applicable")) {
    return (
      <span className="px-2 py-0.5 rounded-tag bg-accent-soft border border-accent-border text-accent font-medium">
        Pending
      </span>
    );
  }
  if (!entry || entry.status === "not_applicable" || entry.planned_applicable === 0) {
    return (
      <span className="px-2 py-0.5 rounded-tag bg-status-untested-bg border border-status-untested-border text-status-untested-fg font-medium">
        N/A (Not applicable)
      </span>
    );
  }
  if (
    entry.status === "insufficient_evidence" ||
    isInsufficientEvidence(entry.completed_applicable, minChecksRequired)
  ) {
    return (
      <span className="px-2 py-0.5 rounded-tag bg-status-medium-bg border border-status-medium-border text-status-medium-fg font-medium">
        Insufficient evidence ({entry.completed_applicable}/{entry.planned_applicable})
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-tag bg-status-verified-bg border border-status-verified-border text-status-verified-fg font-medium">
      Sufficient sample ({entry.completed_applicable}/{entry.planned_applicable})
    </span>
  );
}

export default function ScanCoveragePage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [coverageData, setCoverageData] = useState<CoverageApiPayload | null>(null);
  const [scanState, setScanState] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadCoverage = useCallback(async () => {
    setLoading(true);
    try {
      const [covRes, statusRes] = await Promise.allSettled([
        apiJson<CoverageApiPayload>(`/api/v1/scans/${scanId}/coverage`),
        apiJson<{ state?: string }>(`/api/v1/scans/${scanId}/status`),
      ]);
      if (covRes.status !== "fulfilled") {
        throw covRes.reason instanceof Error ? covRes.reason : new Error("Failed to load coverage telemetry");
      }
      setCoverageData(covRes.value);
      if (statusRes.status === "fulfilled" && statusRes.value?.state) {
        setScanState(statusRes.value.state.toLowerCase());
      }
      setSyncedAt(new Date().toISOString());
      setHasLoadedOnce(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load coverage telemetry");
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    void loadCoverage();
  }, [loadCoverage]);

  const engines = coverageData?.engines ?? [];
  const activeStates = new Set(["queued", "validating", "discovering", "scanning", "normalizing", "reporting"]);
  const scanActive =
    activeStates.has(scanState) ||
    engines.some((e) => ["queued", "running"].includes(e.state.toLowerCase()));
  const engineCov = computeEngineExecutionCoverage(engines.map((e) => ({ status: e.state })));
  const hasBackendCounts = (coverageData?.planned_applicable ?? 0) > 0;
  const completedApplicable = hasBackendCounts
    ? coverageData!.completed_applicable
    : engineCov.completedApplicable;
  const plannedApplicable = hasBackendCounts
    ? coverageData!.planned_applicable
    : engineCov.plannedApplicable;
  const coveragePct = hasBackendCounts
    ? coverageData!.coverage_pct
    : engineCov.percent;
  const coverageLabel =
    typeof coveragePct === "number" ? `${coveragePct.toFixed(1)}%` : "N/A";

  const subnav = buildScanSubnav(scanId, { engines: engines.length });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref={`/dashboard/scan/${scanId}`}
          backLabel={`Scan ${scanId.slice(0, 8)}`}
          title="Coverage & Scoring Weights"
          subtitle="Transparent Eq. 2 check coverage kept strictly separate from the Security Posture Index."
          syncedAt={syncedAt ?? undefined}
          refreshing={loading && hasLoadedOnce}
          onRefresh={loadCoverage}
        />
        <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={loadCoverage} className="text-xs underline font-medium">Retry</button>
        </div>
      )}

      {loading && !hasLoadedOnce ? (
        <DirectorySkeleton />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-6">
              <CoverageMeter
                coveragePct={coveragePct}
                completedApplicable={completedApplicable}
                plannedApplicable={plannedApplicable}
              />
            </div>

            <div className="lg:col-span-6 rounded-outer panel-machined border border-subtle p-5 space-y-3 text-xs">
              <div className="section-label">Eq. 2 Denominator Breakdown</div>
              <p className="font-mono text-ink-primary">
                C = 100 × {completedApplicable} / {plannedApplicable} = {coverageLabel}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
                <div className="p-2.5 rounded-control bg-elevated border border-subtle">
                  <div className="text-ink-muted">Completed checks</div>
                  <div className="text-lg font-semibold text-status-verified-fg">{completedApplicable}</div>
                </div>
                <div className="p-2.5 rounded-control bg-elevated border border-subtle">
                  <div className="text-ink-muted">Not tested / unrun</div>
                  <div className="text-lg font-semibold text-ink-primary">
                    {Math.max(0, plannedApplicable - completedApplicable)}
                  </div>
                </div>
                <div className="p-2.5 rounded-control bg-elevated border border-subtle">
                  <div className="text-ink-muted">Failed engines</div>
                  <div className="text-lg font-semibold text-status-critical-fg">{engineCov.failed}</div>
                </div>
                <div className="p-2.5 rounded-control bg-elevated border border-subtle">
                  <div className="text-ink-muted">Skipped engines</div>
                  <div className="text-lg font-semibold text-status-medium-fg">{engineCov.skipped}</div>
                </div>
              </div>
              <p className="text-ink-muted leading-relaxed">
                Only <span className="font-mono">not_applicable</span> checks are excluded from the denominator. Failed or unexecuted checks never inflate coverage.
              </p>
            </div>
          </div>

          <section className="rounded-outer panel-machined border border-subtle overflow-hidden">
            <div className="px-5 py-3.5 bg-rail border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink-primary">Category Weights &amp; Evidence Status</h2>
                <p className="text-xs text-ink-muted">
                  Formula {coverageData?.formula_version || CURRENT_FORMULA_VERSION} · Total weight 100%
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs border-collapse tabular-nums">
                <thead className="bg-elevated border-b border-subtle text-ink-muted">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium">Weight</th>
                    <th className="py-2.5 px-4 font-medium">Score</th>
                    <th className="py-2.5 px-4 font-medium">Evidence Status</th>
                    <th className="py-2.5 px-4 font-medium">Included Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {CATEGORY_WEIGHTS.map((cat) => {
                    const backendKey = FRONTEND_TO_BACKEND_CATEGORY[cat.key] || cat.key;
                    const entry = coverageData?.categories?.[backendKey];
                    return (
                      <tr key={cat.key}>
                        <td className="py-2.5 px-4 font-medium text-ink-primary">{cat.label}</td>
                        <td className="py-2.5 px-4 font-mono text-accent">{cat.weightPct}%</td>
                        <td className="py-2.5 px-4 font-mono text-ink-primary">
                          {typeof entry?.score === "number" ? `${entry.score.toFixed(1)}/100` : "N/A"}
                        </td>
                        <td className="py-2.5 px-4">
                          {renderCategoryStatusBadge(entry, cat.minChecksForScore, scanActive)}
                        </td>
                        <td className="py-2.5 px-4 text-ink-muted">{cat.description}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
