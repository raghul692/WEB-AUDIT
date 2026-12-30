"use client";

import React from "react";

export interface CoverageMeterProps {
  readonly coveragePct: number | null | undefined;
  readonly completedApplicable?: number;
  readonly plannedApplicable?: number;
  readonly pending?: boolean;
}

export function CoverageMeter({
  coveragePct,
  completedApplicable,
  plannedApplicable,
  pending = false,
}: CoverageMeterProps) {
  const isApplicable =
    typeof coveragePct === "number" && !Number.isNaN(coveragePct);
  const pct = isApplicable ? Math.min(100, Math.max(0, coveragePct)) : 0;

  return (
    <div className="rounded-outer panel-machined border border-subtle p-4 sm:p-5 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-ink-primary">Check Coverage</div>
          <div className="text-[12px] text-ink-muted mt-0.5 leading-relaxed">
            Reported separately from Posture Index · Not tested never counts as passed
          </div>
        </div>
        <span
          className={`font-semibold tabular-nums shrink-0 leading-none ${
            isApplicable
              ? "text-[20px] text-accent"
              : "text-[13px] font-mono text-ink-muted pt-0.5"
          }`}
        >
          {isApplicable ? `${pct.toFixed(1)}%` : pending ? "Pending" : "N/A"}
        </span>
      </div>

      <div className="space-y-2">
        <div
          className="relative w-full h-2.5 bg-code rounded-full overflow-hidden border border-subtle"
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
          <div className="flex items-center justify-between gap-2 text-[12px] text-ink-secondary tabular-nums">
            <span>
              {completedApplicable} / {plannedApplicable} applicable checks completed
            </span>
            {pending && plannedApplicable === 0 && (
              <span className="text-[11px] font-mono text-ink-muted">Awaiting engine plan</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
