"use client";

import React from "react";

export interface ScoreGaugeProps {
  readonly score: number | null | undefined;
  readonly formulaVersion?: string;
  readonly label?: string;
}

export function ScoreGauge({
  score,
  formulaVersion = "1.0.0",
  label = "Security Posture Index",
}: ScoreGaugeProps) {
  const valid = typeof score === "number" && !Number.isNaN(score);
  const clamped = valid ? Math.min(100, Math.max(0, score)) : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeVar = !valid
    ? "var(--border-strong)"
    : clamped >= 80
    ? "var(--status-verified-fg)"
    : clamped >= 55
    ? "var(--status-medium-fg)"
    : "var(--status-critical-fg)";

  const bandLabel = !valid
    ? "Not scored"
    : clamped >= 80
    ? "Healthy"
    : clamped >= 55
    ? "Needs attention"
    : "At risk";

  const cleanVersion = formulaVersion.replace(/^[vV]+/, "");

  return (
    <div className="rounded-[8px] bg-sheet border border-subtle p-4 flex items-center gap-4">
      <div
        className="relative w-20 h-20 shrink-0 flex items-center justify-center"
        role="img"
        aria-label={
          valid
            ? `${label}: ${clamped.toFixed(0)} out of 100, ${bandLabel}`
            : `${label}: Not available`
        }
      >
        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
          <circle
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke="var(--surface-interactive)"
            strokeWidth="5"
          />
          <circle
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke={strokeVar}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={valid ? dashOffset : circumference}
            className="transition-all duration-standard ease-standard"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[19px] font-semibold text-ink-primary tabular-nums leading-none">
            {valid ? clamped.toFixed(0) : "N/A"}
          </span>
          {valid && <span className="text-[11px] text-ink-muted tabular-nums mt-0.5">/ 100</span>}
        </div>
      </div>

      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[14px] font-semibold text-ink-primary">{label}</span>
          <span className="px-1.5 py-0.5 rounded-[4px] bg-code border border-subtle text-[11px] text-ink-secondary tabular-nums">
            v{cleanVersion}
          </span>
        </div>
        <p className="text-[12.5px] text-ink-secondary font-medium">
          0–100 · higher is healthier
        </p>
        <p className="text-[12px] text-ink-muted leading-relaxed">
          {bandLabel}. Reported separately from check coverage.
        </p>
      </div>
    </div>
  );
}
