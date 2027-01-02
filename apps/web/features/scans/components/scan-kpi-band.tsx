"use client";

import React from "react";
import { formatDurationCompact, formatElapsedTimer } from "@/features/scans/scan-profile-manifest";

export interface SeverityBreakdown {
  readonly critical: number;
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly informational: number;
}

export interface ScanKpiBandProps {
  readonly riskScore: number | null | undefined;
  readonly formulaVersion?: string;
  readonly coveragePct: number | null | undefined;
  readonly completedApplicable: number;
  readonly plannedApplicable: number;
  readonly findingsTotal: number;
  readonly severityBreakdown: SeverityBreakdown;
  readonly assetsDiscovered: number;
  readonly isTerminal: boolean;
  readonly elapsedSeconds?: number | null;
  readonly durationMs?: number | null;
}

const SEVERITY_DOTS: readonly {
  readonly key: keyof SeverityBreakdown;
  readonly short: string;
  readonly label: string;
  readonly dotClass: string;
}[] = [
  { key: "critical", short: "C", label: "Critical", dotClass: "bg-status-critical-fg" },
  { key: "high", short: "H", label: "High", dotClass: "bg-status-high-fg" },
  { key: "medium", short: "M", label: "Medium", dotClass: "bg-status-medium-fg" },
  { key: "low", short: "L", label: "Low", dotClass: "bg-status-low-fg" },
  { key: "informational", short: "I", label: "Informational", dotClass: "bg-ink-muted" },
];

export function ScanKpiBand({
  riskScore,
  formulaVersion = "1.0.0",
  coveragePct,
  completedApplicable,
  plannedApplicable,
  findingsTotal,
  severityBreakdown,
  assetsDiscovered,
  isTerminal,
  elapsedSeconds,
  durationMs,
}: ScanKpiBandProps) {
  const hasScore = typeof riskScore === "number" && !Number.isNaN(riskScore);
  const clampedScore = hasScore ? Math.min(100, Math.max(0, riskScore)) : 0;
  const formattedScore = hasScore
    ? Number.isInteger(clampedScore)
      ? clampedScore.toFixed(0)
      : clampedScore.toFixed(1)
    : null;

  const scoreToneClass = !hasScore
    ? "text-ink-muted"
    : clampedScore >= 80
    ? "text-status-verified-fg"
    : clampedScore >= 55
    ? "text-status-medium-fg"
    : "text-status-critical-fg";

  const scoreBandText = !hasScore
    ? isTerminal
      ? "Not scored"
      : "Pending completion"
    : clampedScore >= 80
    ? "Healthy posture"
    : clampedScore >= 55
    ? "Needs attention"
    : "At risk";

  const hasCoverage = typeof coveragePct === "number" && !Number.isNaN(coveragePct);
  const clampedCoverage = hasCoverage ? Math.min(100, Math.max(0, coveragePct)) : 0;

  const cleanVersion = formulaVersion.replace(/^[vV]+/, "");

  const durationCaption = isTerminal
    ? typeof durationMs === "number"
      ? `Completed in ${formatDurationCompact(durationMs)}`
      : "Same-origin scope"
    : typeof elapsedSeconds === "number"
    ? `Elapsed ${formatElapsedTimer(elapsedSeconds)}`
    : "Same-origin scope";

  return (
    <section
      aria-label="Scan key metrics"
      className="rounded-outer border border-subtle bg-subtle grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden"
    >
      {/* 1. Posture Score */}
      <div className="bg-sheet p-4 sm:px-5 sm:py-4 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-ink-muted">Posture score</span>
          <span className="font-mono text-[10.5px] text-ink-muted tabular-nums">
            v{cleanVersion}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5 tabular-nums">
          {formattedScore !== null ? (
            <>
              <span className={`font-mono text-2xl font-semibold leading-none ${scoreToneClass}`}>
                {formattedScore}
              </span>
              <span className="font-mono text-xs text-ink-muted">/ 100</span>
            </>
          ) : (
            <span className="font-mono text-base font-medium text-ink-muted leading-none py-1">
              {isTerminal ? "Not scored" : "Pending"}
            </span>
          )}
        </div>

        <div className="text-[11.5px] text-ink-secondary">{scoreBandText}</div>
      </div>

      {/* 2. Check Coverage */}
      <div className="bg-sheet p-4 sm:px-5 sm:py-4 flex flex-col justify-between gap-2">
        <div className="text-[12px] font-medium text-ink-muted">Check coverage</div>

        <div className="space-y-2">
          <div className="font-mono text-2xl font-semibold leading-none tabular-nums text-ink-primary">
            {hasCoverage ? (
              `${clampedCoverage.toFixed(1)}%`
            ) : (
              <span className="text-base font-medium text-ink-muted">
                {isTerminal ? "N/A" : "Pending"}
              </span>
            )}
          </div>
          <div
            className="h-1 w-full rounded-full bg-code overflow-hidden"
            role="progressbar"
            aria-label="Check coverage percentage"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={hasCoverage ? Math.round(clampedCoverage) : undefined}
          >
            <div
              className="h-full bg-action rounded-full transition-[width] duration-300 ease-standard"
              style={{ width: `${clampedCoverage}%` }}
            />
          </div>
        </div>

        <div className="text-[11.5px] text-ink-muted tabular-nums">
          <span className="font-mono text-ink-secondary">
            {completedApplicable} / {plannedApplicable} checks
          </span>{" "}
          · Independent of score
        </div>
      </div>

      {/* 3. Findings */}
      <div className="bg-sheet p-4 sm:px-5 sm:py-4 flex flex-col justify-between gap-2">
        <div className="text-[12px] font-medium text-ink-muted">Findings</div>

        <div className="font-mono text-2xl font-semibold leading-none tabular-nums text-ink-primary">
          {!isTerminal && findingsTotal === 0 ? (
            <span className="text-base font-medium text-ink-muted">Scanning…</span>
          ) : (
            findingsTotal
          )}
        </div>

        {findingsTotal > 0 ? (
          <div
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-ink-secondary tabular-nums"
            aria-label="Findings severity breakdown"
          >
            {SEVERITY_DOTS.map((sev) => (
              <span
                key={sev.key}
                title={`${sev.label}: ${severityBreakdown[sev.key]}`}
                className="inline-flex items-center gap-1"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${sev.dotClass}`} aria-hidden="true" />
                <span>
                  {sev.short} {severityBreakdown[sev.key]}
                </span>
              </span>
            ))}
          </div>
        ) : (
          <div className="text-[11.5px] text-ink-muted">
            {isTerminal ? "0 found" : "Waiting for engine results"}
          </div>
        )}
      </div>

      {/* 4. Assets Discovered */}
      <div className="bg-sheet p-4 sm:px-5 sm:py-4 flex flex-col justify-between gap-2">
        <div className="text-[12px] font-medium text-ink-muted">Assets discovered</div>

        <div className="font-mono text-2xl font-semibold leading-none tabular-nums text-ink-primary">
          {assetsDiscovered}
        </div>

        <div className="text-[11.5px] font-mono text-ink-muted tabular-nums">
          {durationCaption}
        </div>
      </div>
    </section>
  );
}
