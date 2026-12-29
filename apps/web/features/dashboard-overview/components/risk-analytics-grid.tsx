"use client";

import React from "react";
import Link from "next/link";
import { SeverityGlyph } from "@/components/severity-badge";
import type { CategoryHealthItem, DistributionSegment } from "../types";

export interface RiskAnalyticsGridProps {
  readonly severitySegments: readonly DistributionSegment[];
  readonly verificationSegments: readonly DistributionSegment[];
  readonly categoryHealth: readonly CategoryHealthItem[];
}

const SEVERITY_BAR_CLASS: Readonly<Record<string, string>> = {
  critical: "bg-status-critical-fg",
  high: "bg-status-high-fg",
  medium: "bg-status-medium-fg",
  low: "bg-status-low-fg",
  informational: "bg-ink-muted",
};

const SEVERITY_TEXT_CLASS: Readonly<Record<string, string>> = {
  critical: "text-status-critical-fg",
  high: "text-status-high-fg",
  medium: "text-status-medium-fg",
  low: "text-status-low-fg",
  informational: "text-ink-muted",
};

const VERIFICATION_BAR_CLASS: Readonly<Record<string, string>> = {
  confirmed: "bg-status-verified-fg",
  likely: "bg-status-low-fg",
  potential: "bg-status-medium-fg",
  not_tested: "bg-ink-muted",
  not_reproducible: "bg-strong",
  not_applicable: "bg-elevated",
};

function computeCategoryHealthBar(cat: CategoryHealthItem): {
  pct: number;
  barClass: string;
  label: string;
} {
  if (cat.latestScore !== null) {
    const clamped = Math.max(0, Math.min(100, cat.latestScore));
    const barClass =
      clamped >= 80
        ? "bg-status-verified-fg"
        : clamped >= 55
        ? "bg-status-medium-fg"
        : "bg-status-critical-fg";
    return { pct: clamped, barClass, label: `${clamped.toFixed(0)}/100` };
  }
  if (cat.criticalCount > 0) {
    return { pct: 100, barClass: "bg-status-critical-fg", label: `${cat.openCount} open` };
  }
  if (cat.openCount > 0) {
    const barPct = Math.min(100, cat.openCount * 18);
    return { pct: barPct, barClass: "bg-status-high-fg", label: `${cat.openCount} open` };
  }
  return { pct: 0, barClass: "bg-status-verified-fg", label: "0 open" };
}

export function RiskAnalyticsGrid({
  severitySegments,
  verificationSegments,
  categoryHealth,
}: RiskAnalyticsGridProps) {
  const openTotal = severitySegments.reduce((sum, s) => sum + s.count, 0);
  const allFindingsTotal = verificationSegments.reduce((sum, s) => sum + s.count, 0);

  return (
    <section
      aria-label="Severity, verification honesty, and domain health analysis"
      className="grid grid-cols-1 md:grid-cols-2 gap-4"
    >
      {/* Card 1: Severity & Verification Breakdown */}
      <article className="rounded-inner bg-sheet border border-subtle p-4 sm:p-5 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-ink-primary">
            Severity &amp; Evidence Verification
          </h2>
          <p className="text-xs text-ink-secondary">
            Open risk distribution paired with deterministic verification certainty
          </p>
        </div>

        {/* Stacked Severity Bar */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink-primary">Open findings by severity</span>
            <span className="font-mono text-ink-muted tabular-nums">{openTotal} open</span>
          </div>

          <div
            className="h-2.5 w-full rounded-full bg-code border border-subtle overflow-hidden flex"
            role="img"
            aria-label={`Severity split across ${openTotal} open findings`}
          >
            {openTotal === 0 ? (
              <div className="h-full w-full bg-elevated" />
            ) : (
              severitySegments
                .filter((s) => s.count > 0)
                .map((seg) => (
                  <div
                    key={seg.key}
                    style={{ width: `${Math.max(4, seg.percentage)}%` }}
                    className={`h-full ${SEVERITY_BAR_CLASS[seg.key] || "bg-ink-muted"}`}
                    title={`${seg.label}: ${seg.count} (${seg.percentage}%)`}
                  />
                ))
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-0.5">
            {severitySegments.map((seg) => (
              <Link
                key={seg.key}
                href={`/dashboard/findings?severity=${seg.key}`}
                className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-tag bg-code border border-subtle hover:border-strong text-xs transition-colors duration-quick"
              >
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    SEVERITY_TEXT_CLASS[seg.key] || "text-ink-muted"
                  }`}
                >
                  <SeverityGlyph severity={seg.key} />
                  <span className="text-ink-secondary">{seg.label}</span>
                </span>
                <span className="font-mono font-medium text-ink-primary tabular-nums">
                  {seg.count}
                </span>
              </Link>
            ))}
          </div>
        </div>

        {/* Verification Certainty Breakdown */}
        <div className="pt-4 border-t border-subtle space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink-primary">Verification honesty</span>
            <span className="font-mono text-ink-muted tabular-nums">{allFindingsTotal} total</span>
          </div>

          <div className="space-y-2">
            {verificationSegments.slice(0, 4).map((seg) => (
              <div key={seg.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-ink-secondary">{seg.label}</span>
                  <span className="font-mono text-ink-primary">
                    {seg.count}{" "}
                    <span className="text-ink-muted">({seg.percentage}%)</span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-code overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      VERIFICATION_BAR_CLASS[seg.key] || "bg-ink-muted"
                    }`}
                    style={{ width: `${seg.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </article>

      {/* Card 2: Audit Category Health */}
      <article className="rounded-inner bg-sheet border border-subtle p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Control Domain Health
            </h2>
            <p className="text-xs text-ink-secondary">
              Weighted posture across all 8 audit domains
            </p>
          </div>
          <Link
            href="/dashboard/findings"
            className="text-xs font-medium text-accent hover:underline shrink-0"
          >
            All domains →
          </Link>
        </div>

        <div className="space-y-2.5">
          {categoryHealth.map((cat) => {
            const bar = computeCategoryHealthBar(cat);
            return (
              <Link
                key={cat.key}
                href={`/dashboard/findings?category=${cat.key}`}
                className="block rounded-tag px-2.5 py-1.5 -mx-1 hover:bg-elevated transition-colors duration-quick"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-ink-primary truncate">{cat.label}</span>
                    <span className="font-mono text-[11px] text-ink-muted shrink-0">
                      {cat.weightPct}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {cat.criticalCount > 0 && (
                      <span className="text-[11px] font-medium text-status-critical-fg">
                        {cat.criticalCount} crit
                      </span>
                    )}
                    <span className="font-mono text-ink-secondary">{bar.label}</span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-code overflow-hidden">
                  <div
                    className={`h-full rounded-full ${bar.barClass}`}
                    style={{ width: `${bar.pct}%` }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </article>
    </section>
  );
}
