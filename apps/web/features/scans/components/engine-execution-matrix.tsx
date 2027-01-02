"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, MinusCircle } from "lucide-react";
import { formatEngineName, formatEngineOutcome } from "@/lib/api-utils";
import {
  PENDING_ENGINE_QUEUE_PREVIEW,
  formatDurationCompact,
} from "@/features/scans/scan-profile-manifest";

export interface EngineJobRow {
  readonly id: string;
  readonly engine: string;
  readonly engine_version: string;
  readonly state: string;
  readonly started_at?: string | null;
  readonly completed_at?: string | null;
  readonly error?: string | null;
}

export interface EngineExecutionMatrixProps {
  readonly scanId: string;
  readonly engines: readonly EngineJobRow[];
  readonly findingsByEngine: Readonly<Record<string, number>>;
  readonly isTerminal: boolean;
}

const SHORT_ENGINE_OVERRIDES: Readonly<Record<string, string>> = {
  seo: "SEO & Indexing",
  dns_tls: "DNS & TLS",
  crawler: "Route Crawler",
  browser: "Frontend & Browser",
  compatibility: "Browser Compatibility",
  reliability: "Reliability & Routing",
  privacy: "Privacy & Consent",
};

function displayEngineLabel(rawEngine: string): string {
  const key = rawEngine.trim().toLowerCase();
  return SHORT_ENGINE_OVERRIDES[key] || formatEngineName(rawEngine);
}

function computeEngineDurationMs(job: EngineJobRow): number | null {
  if (!job.started_at || !job.completed_at) return null;
  const start = Date.parse(job.started_at);
  const end = Date.parse(job.completed_at);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return end - start;
}

function renderStatusCell(state: string, findingsCount: number) {
  const normalized = state.toLowerCase();
  const label = formatEngineOutcome(
    normalized,
    normalized === "completed" ? findingsCount : undefined
  );

  if (normalized === "completed" && findingsCount > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-status-medium-fg font-medium">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (normalized === "completed" || normalized === "passed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-status-verified-fg font-medium">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (normalized === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-status-critical-fg font-medium">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (normalized === "running" || normalized === "queued") {
    return (
      <span className="inline-flex items-center gap-1.5 text-accent font-medium">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-ink-muted">
      <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function EngineExecutionMatrix({
  scanId,
  engines,
  findingsByEngine,
  isTerminal,
}: EngineExecutionMatrixProps) {
  return (
    <div className="rounded-outer border border-subtle bg-sheet overflow-hidden">
      <div className="px-4 py-3 sm:px-5 border-b border-subtle flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
          <h2 className="text-[13.5px] font-semibold text-ink-primary whitespace-nowrap">
            Engine execution
          </h2>
          <span className="font-mono text-[11px] text-ink-muted tabular-nums truncate">
            {engines.length > 0
              ? `${engines.length} ${engines.length === 1 ? "job" : "jobs"}`
              : isTerminal
              ? "0 jobs"
              : "Awaiting discovery completion"}
          </span>
        </div>

        <Link
          href={`/dashboard/scan/${scanId}/engines`}
          className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0"
        >
          View matrix →
        </Link>
      </div>

      {engines.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-subtle text-[11px] font-medium text-ink-muted bg-rail/60">
                <th scope="col" className="py-2.5 px-4 sm:px-5 font-medium">
                  Engine
                </th>
                <th scope="col" className="py-2.5 px-3 font-medium">
                  Status
                </th>
                <th scope="col" className="py-2.5 px-4 sm:px-3 font-medium text-right">
                  Findings
                </th>
                <th scope="col" className="hidden sm:table-cell py-2.5 px-5 font-medium text-right">
                  Duration
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle/70">
              {engines.map((job) => {
                const count = findingsByEngine[job.engine] ?? 0;
                const normalized = job.state.toLowerCase();
                const isDone =
                  normalized === "completed" ||
                  normalized === "passed" ||
                  normalized === "failed";
                const durationMs = computeEngineDurationMs(job);
                const durationText =
                  durationMs !== null
                    ? formatDurationCompact(durationMs)
                    : normalized === "running"
                    ? "Active"
                    : "—";

                return (
                  <tr key={job.id} className="hover:bg-elevated/40 transition-colors duration-quick">
                    <td className="py-2.5 px-4 sm:px-5">
                      <div className="font-medium text-ink-primary">
                        {displayEngineLabel(job.engine)}
                      </div>
                      {job.error && (
                        <div className="text-[11px] text-status-critical-fg truncate max-w-[260px] mt-0.5">
                          {job.error}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {renderStatusCell(job.state, count)}
                    </td>
                    <td className="py-2.5 px-4 sm:px-3 text-right font-mono tabular-nums text-ink-secondary">
                      <div>{isDone || count > 0 ? count : "—"}</div>
                      <div className="sm:hidden text-[10.5px] text-ink-muted">{durationText}</div>
                    </td>
                    <td className="hidden sm:table-cell py-2.5 px-5 text-right font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {durationText}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : isTerminal ? (
        <div className="px-4 py-6 sm:px-5 text-xs text-ink-muted">
          No engine jobs were recorded for this run.
        </div>
      ) : (
        <div className="divide-y divide-subtle/60">
          {PENDING_ENGINE_QUEUE_PREVIEW.map((slot) => (
            <div
              key={slot.key}
              className="px-4 py-2.5 sm:px-5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-border-strong shrink-0" aria-hidden="true" />
                <span className="font-medium text-ink-secondary truncate">{slot.label}</span>
                <span className="text-[11px] text-ink-muted hidden sm:inline truncate">
                  {slot.scope}
                </span>
              </div>
              <span className="font-mono text-[11px] text-ink-muted shrink-0">Queued</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
