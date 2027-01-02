"use client";

import React from "react";
import { CheckCircle2, Globe, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import { pluralize } from "@/lib/api-utils";
import type { OverviewKpis } from "../types";

export interface KpiTelemetryStripProps {
  readonly kpis: OverviewKpis;
}

function DeltaPill({ delta }: { readonly delta: number | null }) {
  if (delta === null) return null;
  const positive = delta >= 0;
  const Icon = positive ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-tag text-[11px] font-medium tabular-nums border ${
        positive
          ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
          : "bg-status-critical-bg border-status-critical-border text-status-critical-fg"
      }`}
    >
      <Icon className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
      <span>
        {positive ? "+" : ""}
        {delta.toFixed(1)} pts
      </span>
    </span>
  );
}

export function KpiTelemetryStrip({ kpis }: KpiTelemetryStripProps) {
  const coveragePct =
    kpis.avgCoverage !== null ? Math.min(100, Math.max(0, kpis.avgCoverage)) : 0;

  return (
    <section
      aria-label="Workspace key posture metrics"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
    >
      {/* 1. Security Posture Index */}
      <article className="rounded-inner bg-sheet border border-subtle p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted">Security Posture Index</span>
          <DeltaPill delta={kpis.postureDelta} />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-semibold text-ink-primary tabular-nums tracking-tight">
            {kpis.avgPosture !== null ? `${kpis.avgPosture.toFixed(0)} / 100` : "N/A"}
          </div>
          <span className="font-mono text-[11px] text-ink-muted px-1.5 py-0.5 rounded-tag bg-code border border-subtle">
            v{kpis.latestFormulaVersion}
          </span>
        </div>
        <p className="text-xs text-ink-secondary">
          0–100 · higher is healthier across {pluralize(kpis.completedScansCount, "completed run")}
        </p>
      </article>

      {/* 2. Independent Check Coverage */}
      <article className="rounded-inner bg-sheet border border-subtle p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted">Executed Coverage</span>
          {kpis.notTestedCount > 0 && (
            <span className="untested-chip text-[11px]">{kpis.notTestedCount} Not tested</span>
          )}
        </div>
        <div className="space-y-2">
          <div
            className={`text-2xl font-semibold tabular-nums tracking-tight ${
              kpis.avgCoverage !== null ? "text-status-verified-fg" : "text-ink-muted"
            }`}
          >
            {kpis.avgCoverage !== null ? `${kpis.avgCoverage.toFixed(0)}%` : "N/A"}
          </div>
          <div
            className="h-1.5 w-full rounded-full bg-code border border-subtle overflow-hidden"
            role="progressbar"
            aria-label="Mean applicable check coverage"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={kpis.avgCoverage !== null ? Math.round(coveragePct) : undefined}
          >
            <div
              className="h-full bg-status-verified-fg rounded-full transition-all duration-standard ease-standard"
              style={{ width: `${coveragePct}%` }}
            />
          </div>
        </div>
        <p className="text-xs text-ink-secondary">
          Reported separately from Posture · unrun checks never pass
        </p>
      </article>

      {/* 3. Open Issues & Resolution */}
      <article className="rounded-inner bg-sheet border border-subtle p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted">Open Findings</span>
          <ShieldAlert className="w-4 h-4 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-semibold text-ink-primary tabular-nums tracking-tight">
            {kpis.openFindingsCount}
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-status-verified-fg tabular-nums">
            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.65} aria-hidden="true" />
            <span>{kpis.resolvedFindingsCount} resolved</span>
          </span>
        </div>
        <p className="text-xs text-ink-secondary tabular-nums">
          <span className="text-status-critical-fg font-medium">{kpis.criticalCount} critical</span>
          {" · "}
          <span className="text-status-high-fg font-medium">{kpis.highCount} high</span>
          {" · "}
          <span>{kpis.mediumCount} medium</span>
        </p>
      </article>

      {/* 4. Target Verification Readiness */}
      <article className="rounded-inner bg-sheet border border-subtle p-4 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted">Target Inventory</span>
          <Globe className="w-4 h-4 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-semibold text-ink-primary tabular-nums tracking-tight">
            {kpis.verifiedTargetsCount}{" "}
            <span className="text-sm font-normal text-ink-muted">/ {kpis.totalTargetsCount}</span>
          </div>
          <span className="text-xs text-ink-secondary tabular-nums">
            {pluralize(kpis.totalScansCount, "run")} in window
          </span>
        </div>
        <p className="text-xs text-ink-secondary">
          Verified domains unlock deep authenticated audit capabilities
        </p>
      </article>
    </section>
  );
}
