"use client";

import React from "react";
import Link from "next/link";
import { Activity, ArrowUpRight, Layers } from "lucide-react";
import { formatEngineName, formatScanStatus, pluralize } from "@/lib/api-utils";
import type { ScanRunItem, ScanStatusSnapshot } from "../types";

export interface ActiveScanMonitorProps {
  readonly scan: ScanRunItem;
  readonly status: ScanStatusSnapshot | null;
  readonly targetDomain: string;
}

const PIPELINE_STEPS = [
  { key: "queued", label: "Queued" },
  { key: "validating", label: "SSRF Gate" },
  { key: "discovering", label: "Crawler" },
  { key: "scanning", label: "Engines" },
  { key: "normalizing", label: "Scoring" },
  { key: "reporting", label: "PDF Build" },
] as const;

function getStepIndex(state: string): number {
  const idx = PIPELINE_STEPS.findIndex((step) => step.key === state);
  return idx >= 0 ? idx : 0;
}

export function ActiveScanMonitor({
  scan,
  status,
  targetDomain,
}: ActiveScanMonitorProps) {
  const currentState = status?.state || scan.state;
  const activeIndex = getStepIndex(currentState);
  const completed = status?.engines_completed ?? 0;
  const total = status?.engines_total ?? 0;
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 12;
  const activeEngine = status?.active_engine
    ? formatEngineName(status.active_engine)
    : formatScanStatus(currentState);

  return (
    <section
      aria-label="Live Scan Pipeline"
      className="rounded-outer panel-machined border border-accent-border p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-control bg-accent-soft border border-accent-border flex items-center justify-center text-accent shrink-0">
            <Activity className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-ink-primary">Live Scan Pipeline</h2>
              <span className="font-mono text-xs text-ink-muted truncate">{targetDomain}</span>
              <span className="px-2 py-0.5 rounded-tag bg-accent-soft border border-accent-border text-[11px] font-medium text-accent capitalize">
                {formatScanStatus(currentState)}
              </span>
            </div>
            <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
              {total > 0 ? `${completed} / ${total} engines completed` : "Initializing pipeline"}
              {" · "}
              Active: <span className="text-ink-primary font-medium">{activeEngine}</span>
              {status && status.assets_discovered > 0
                ? ` · ${pluralize(status.assets_discovered, "asset")} discovered`
                : ""}
            </p>
          </div>
        </div>

        <Link
          href={`/dashboard/scan/${scan.id}`}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick shrink-0"
        >
          <span>Inspect live run</span>
          <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      {/* Stage Stepper + Progress Bar */}
      <div className="space-y-2">
        <div
          className="h-1.5 w-full rounded-full bg-code border border-subtle overflow-hidden"
          role="progressbar"
          aria-label="Active scan engine progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div
            className="h-full bg-action transition-all duration-standard ease-standard rounded-full"
            style={{ width: `${pct}%` }}
          />
        </div>

        <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-[11px]">
          {PIPELINE_STEPS.map((step, index) => {
            const isDone = index < activeIndex;
            const isCurrent = index === activeIndex;
            return (
              <li
                key={step.key}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-tag border truncate ${
                  isCurrent
                    ? "bg-accent-soft border-accent-border text-accent font-medium"
                    : isDone
                    ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                    : "bg-code border-subtle text-ink-muted"
                }`}
              >
                <Layers className="w-3 h-3 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                <span className="truncate">{step.label}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
