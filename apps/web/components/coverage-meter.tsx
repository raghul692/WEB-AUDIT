"use client";

import React from "react";

export interface CoverageMeterProps {
  readonly coveragePct: number | null | undefined;
  readonly completedApplicable?: number;
  readonly plannedApplicable?: number;
}

export function CoverageMeter({
  coveragePct,
  completedApplicable,
  plannedApplicable,
}: CoverageMeterProps) {
  const isApplicable =
    typeof coveragePct === "number" && !Number.isNaN(coveragePct);
  const pct = isApplicable ? Math.min(100, Math.max(0, coveragePct)) : 0;

  return (
    <div className="rounded-[8px] bg-sheet border border-subtle p-4 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-ink-primary">Check Coverage</div>
          <div className="text-[12px] text-ink-muted mt-0.5">
            Reported separately from Posture Index · Not tested never counts as passed
          </div>
        </div>
        <span className="text-[19px] font-semibold text-accent tabular-nums shrink-0 leading-none">
          {isApplicable ? `${pct.toFixed(1)}%` : "N/A"}
        </span>
      </div>
      <div
        className="w-full h-2 bg-code rounded-full overflow-hidden border border-subtle"
        role="progressbar"
        aria-label="Check coverage percentage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isApplicable ? Math.round(pct) : undefined}
        aria-valuetext={isApplicable ? `${pct.toFixed(1)} percent` : "Not available"}
      >
        <div
          className="h-full bg-action transition-all duration-standard ease-standard rounded-full"
          style={{ width: `${pct}%` }}
        />
      </div>
      {completedApplicable !== undefined && plannedApplicable !== undefined && (
        <div className="mt-2.5 text-[12px] text-ink-secondary tabular-nums">
          {completedApplicable} / {plannedApplicable} applicable checks completed
        </div>
      )}
    </div>
  );
}
