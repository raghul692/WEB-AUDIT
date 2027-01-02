"use client";

import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatEngineName, formatScanStatus } from "@/lib/api-utils";
import { formatDurationCompact } from "@/features/scans/scan-profile-manifest";

const FAILURE_STOP_STATES = new Set(["failed", "cancelled", "rejected", "expired"]);
const COMPLETED_TERMINAL_STATES = new Set(["completed", "completed_with_warnings", "partial"]);

export interface ScanPipelineStepperProps {
  readonly state: string;
  readonly assetsDiscovered?: number;
  readonly enginesCompleted?: number;
  readonly enginesTotal?: number;
  readonly activeEngine?: string | null;
  readonly durationMs?: number | null;
  readonly completedApplicable?: number;
  readonly plannedApplicable?: number;
  readonly formulaVersion?: string;
}

function buildPhaseLabel(state: string, activeEngine?: string | null): string {
  const normalized = state.toLowerCase();
  if (normalized === "queued") return "Queued for worker dispatch…";
  if (normalized === "validating") return "Validating target & SSRF scope guardrails…";
  if (normalized === "discovering") return "Discovering same-origin pages…";
  if (normalized === "scanning") {
    return activeEngine
      ? `Running ${formatEngineName(activeEngine)}…`
      : "Running passive & lab inspection engines…";
  }
  if (normalized === "normalizing") return "Computing posture score & coverage…";
  if (normalized === "reporting") return "Compiling deterministic PDF dossier…";
  return formatScanStatus(normalized);
}

export function ScanPipelineStepper({
  state,
  assetsDiscovered = 0,
  enginesCompleted = 0,
  enginesTotal = 0,
  activeEngine,
  durationMs,
  completedApplicable,
  plannedApplicable,
  formulaVersion,
}: ScanPipelineStepperProps) {
  const normalized = state.toLowerCase();
  const isCompletedSuccess = COMPLETED_TERMINAL_STATES.has(normalized);
  const isStopped = FAILURE_STOP_STATES.has(normalized);
  const isTerminal = isCompletedSuccess || isStopped;

  const hasEngineDenominator = enginesTotal > 0;
  const pct = hasEngineDenominator
    ? Math.min(100, Math.max(0, Math.round((enginesCompleted / enginesTotal) * 100)))
    : 0;

  if (isTerminal) {
    const durationText = formatDurationCompact(durationMs);
    const checksText =
      typeof plannedApplicable === "number" && plannedApplicable > 0
        ? `${completedApplicable ?? 0}/${plannedApplicable} applicable checks`
        : hasEngineDenominator
        ? `${enginesCompleted}/${enginesTotal} engines`
        : null;
    const cleanFormula = formulaVersion ? formulaVersion.replace(/^[vV]+/, "") : null;

    return (
      <section
        aria-label="Scan execution summary"
        data-testid={`pipeline-stage-${normalized}`}
        data-status={isStopped ? "stopped" : "done"}
        className="border-y border-subtle py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs"
      >
        <div className="inline-flex items-center gap-2 text-ink-primary font-medium">
          {isStopped ? (
            <AlertTriangle className="w-3.5 h-3.5 text-status-critical-fg shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
          )}
          <span>
            {formatScanStatus(normalized)}
            {durationText !== "—" ? ` in ${durationText}` : ""}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11.5px] text-ink-muted tabular-nums">
          <span>
            {assetsDiscovered} {assetsDiscovered === 1 ? "asset" : "assets"}
          </span>
          {checksText && (
            <>
              <span aria-hidden="true">·</span>
              <span>{checksText}</span>
            </>
          )}
          {cleanFormula && (
            <>
              <span aria-hidden="true">·</span>
              <span>Formula v{cleanFormula}</span>
            </>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Live scan progress"
      data-testid={`pipeline-stage-${normalized}`}
      aria-current="step"
      className="space-y-2"
    >
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs"
      >
        <div className="inline-flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="stage-active-pulse absolute inline-flex h-full w-full rounded-full bg-action opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-action" />
          </span>
          <span className="text-ink-primary font-medium truncate">
            {buildPhaseLabel(normalized, activeEngine)}
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11.5px] text-ink-secondary tabular-nums shrink-0">
          <span>
            {assetsDiscovered} {assetsDiscovered === 1 ? "page" : "pages"} discovered
          </span>
          {hasEngineDenominator && (
            <>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <span className="text-accent">
                {enginesCompleted} / {enginesTotal} engines complete
              </span>
            </>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Scan execution progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={hasEngineDenominator ? pct : undefined}
        aria-valuetext={
          hasEngineDenominator
            ? `${enginesCompleted} of ${enginesTotal} engines complete`
            : buildPhaseLabel(normalized, activeEngine)
        }
        className="relative h-[3px] w-full rounded-full bg-elevated overflow-hidden"
      >
        {hasEngineDenominator ? (
          <div
            className="h-full bg-action rounded-full transition-[width] duration-300 ease-standard"
            style={{ width: `${pct}%` }}
          />
        ) : (
          <div className="h-full bg-action/80 rounded-full progress-indeterminate" />
        )}
      </div>
    </section>
  );
}
