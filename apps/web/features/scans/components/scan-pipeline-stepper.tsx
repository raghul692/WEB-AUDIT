"use client";

import React from "react";
import { AlertTriangle, Check, XCircle } from "lucide-react";
import { formatEngineName, formatScanStatus } from "@/lib/api-utils";

export const PIPELINE_STAGES = [
  { key: "queued", label: "Queued", detail: "Slot reserved" },
  { key: "validating", label: "SSRF & Scope", detail: "Policy locked" },
  { key: "discovering", label: "Crawler", detail: "Route map" },
  { key: "scanning", label: "15 Engines", detail: "Active checks" },
  { key: "normalizing", label: "Scoring", detail: "Posture math" },
  { key: "reporting", label: "PDF Build", detail: "SHA-256 seal" },
  { key: "completed", label: "Complete", detail: "Ready" },
] as const;

const FAILURE_STOP_STATES = new Set(["failed", "cancelled", "rejected", "expired"]);
const COMPLETED_TERMINAL_STATES = new Set(["completed", "completed_with_warnings", "partial"]);

export interface ScanPipelineStepperProps {
  readonly state: string;
  readonly assetsDiscovered?: number;
  readonly enginesCompleted?: number;
  readonly enginesTotal?: number;
  readonly activeEngine?: string | null;
}

type StageNodeStatus = "done" | "active" | "stopped" | "pending";

function resolveStageIndex(state: string): number {
  const normalized = state.toLowerCase();
  if (COMPLETED_TERMINAL_STATES.has(normalized)) return PIPELINE_STAGES.length - 1;
  const found = PIPELINE_STAGES.findIndex((s) => s.key === normalized);
  return found >= 0 ? found : 0;
}

function resolveNodeStatus(
  idx: number,
  currentIndex: number,
  isCompletedSuccess: boolean,
  isStopped: boolean
): StageNodeStatus {
  if (isCompletedSuccess) return "done";
  if (isStopped) {
    if (idx < currentIndex) return "done";
    if (idx === currentIndex) return "stopped";
    return "pending";
  }
  if (idx < currentIndex) return "done";
  if (idx === currentIndex) return "active";
  return "pending";
}

function buildStatusSummary(
  state: string,
  assetsDiscovered: number,
  activeEngine?: string | null
): string {
  const normalized = state.toLowerCase();
  if (normalized === "discovering") {
    return `Discovering same-origin pages (${assetsDiscovered} found so far)…`;
  }
  if (activeEngine) {
    return `Running ${formatEngineName(activeEngine)} · ${assetsDiscovered} page(s) crawled`;
  }
  return `Stage: ${formatScanStatus(normalized)} · ${assetsDiscovered} page(s) crawled`;
}

function renderNodeBadge(status: StageNodeStatus, index: number) {
  if (status === "done") {
    return (
      <span className="w-6 h-6 rounded-full bg-status-verified-bg border border-status-verified-border text-status-verified-fg inline-flex items-center justify-center shrink-0">
        <Check className="w-3.5 h-3.5" strokeWidth={2.25} aria-hidden="true" />
      </span>
    );
  }
  if (status === "stopped") {
    return (
      <span className="w-6 h-6 rounded-full bg-status-critical-bg border border-status-critical-border text-status-critical-fg inline-flex items-center justify-center shrink-0">
        <XCircle className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
      </span>
    );
  }
  if (status === "active") {
    return (
      <span className="relative w-6 h-6 rounded-full bg-accent-soft border border-action text-accent inline-flex items-center justify-center shrink-0">
        <span
          aria-hidden="true"
          className="stage-active-pulse absolute inset-0 rounded-full border border-action"
        />
        <span className="w-2 h-2 rounded-full bg-action" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="w-6 h-6 rounded-full bg-code border border-subtle text-[11px] font-mono text-ink-muted inline-flex items-center justify-center shrink-0 tabular-nums">
      0{index + 1}
    </span>
  );
}

export function ScanPipelineStepper({
  state,
  assetsDiscovered = 0,
  enginesCompleted = 0,
  enginesTotal = 15,
  activeEngine,
}: ScanPipelineStepperProps) {
  const normalized = state.toLowerCase();
  const isCompletedSuccess = COMPLETED_TERMINAL_STATES.has(normalized);
  const isStopped = FAILURE_STOP_STATES.has(normalized);
  const isTerminal = isCompletedSuccess || isStopped;
  const currentIndex = resolveStageIndex(normalized);

  return (
    <section
      aria-label="Scan execution pipeline"
      className="rounded-outer panel-machined border border-subtle overflow-hidden"
    >
      <div className="px-4 py-4 sm:px-5">
        <ol className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 lg:gap-0 relative">
          {PIPELINE_STAGES.map((stage, idx) => {
            const nodeStatus = resolveNodeStatus(idx, currentIndex, isCompletedSuccess, isStopped);
            const isLast = idx === PIPELINE_STAGES.length - 1;
            const segmentDone = idx < currentIndex || isCompletedSuccess;
            const labelClass =
              nodeStatus === "active"
                ? "text-ink-primary font-semibold"
                : nodeStatus === "done"
                ? "text-status-verified-fg font-medium"
                : nodeStatus === "stopped"
                ? "text-status-critical-fg font-medium"
                : "text-ink-muted";

            return (
              <li
                key={stage.key}
                data-testid={`pipeline-stage-${stage.key}`}
                data-status={nodeStatus}
                aria-current={nodeStatus === "active" ? "step" : undefined}
                className={`relative flex lg:flex-col items-center lg:items-start gap-2.5 lg:gap-2 rounded-control px-2.5 py-2 lg:px-1.5 lg:py-0 border lg:border-0 transition-colors duration-quick ${
                  nodeStatus === "active"
                    ? "bg-elevated/80 lg:bg-transparent border-accent-border"
                    : "bg-code/40 lg:bg-transparent border-subtle"
                }`}
              >
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={`hidden lg:block absolute top-3 left-8 right-0 h-[2px] ${
                      segmentDone
                        ? isStopped && idx === currentIndex - 1
                          ? "bg-status-critical-fg"
                          : "bg-status-verified-fg"
                        : "bg-subtle"
                    }`}
                  />
                )}
                <div className="relative z-10 bg-transparent lg:bg-sheet lg:pr-2 rounded-full">
                  {renderNodeBadge(nodeStatus, idx)}
                </div>
                <div className="min-w-0 lg:pr-2">
                  <div className={`text-xs truncate ${labelClass}`}>{stage.label}</div>
                  <div className="text-[11px] text-ink-muted truncate hidden sm:block">
                    {stage.detail}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div
        role="status"
        className="px-4 py-2.5 sm:px-5 bg-rail border-t border-subtle flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
      >
        <span className="inline-flex items-center gap-2 text-ink-secondary">
          {!isTerminal ? (
            <span className="w-1.5 h-1.5 rounded-full bg-action shrink-0" aria-hidden="true" />
          ) : isStopped ? (
            <AlertTriangle className="w-3.5 h-3.5 text-status-critical-fg shrink-0" aria-hidden="true" />
          ) : (
            <Check className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
          )}
          <span>{buildStatusSummary(normalized, assetsDiscovered, activeEngine)}</span>
        </span>
        <span className="font-mono text-accent">
          {enginesCompleted}/{enginesTotal} engines finished
        </span>
      </div>
    </section>
  );
}
