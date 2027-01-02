"use client";

import React, { useId } from "react";
import Link from "next/link";
import { Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import type { ProjectItem, TimeWindow } from "../types";

export interface OverviewHeaderBarProps {
  readonly timeWindow: TimeWindow;
  readonly onTimeWindowChange: (next: TimeWindow) => void;
  readonly projectId: string;
  readonly onProjectIdChange: (next: string) => void;
  readonly projects: readonly ProjectItem[];
  readonly refreshing: boolean;
  readonly lastUpdatedAt: string | null;
  readonly onRefresh: () => void;
}

const WINDOW_OPTIONS: ReadonlyArray<{ value: TimeWindow; label: string }> = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "all", label: "All" },
];

function formatSyncTime(iso: string | null): string {
  if (!iso) return "Syncing";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Updated";
  return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function OverviewHeaderBar({
  timeWindow,
  onTimeWindowChange,
  projectId,
  onProjectIdChange,
  projects,
  refreshing,
  lastUpdatedAt,
  onRefresh,
}: OverviewHeaderBarProps) {
  const projectSelectId = useId();

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] font-semibold text-ink-primary tracking-[-0.025em]">
              Overview
            </h1>
            {lastUpdatedAt && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] text-ink-muted tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-status-verified-fg" aria-hidden="true" />
                <time dateTime={lastUpdatedAt}>Synced {formatSyncTime(lastUpdatedAt)}</time>
              </span>
            )}
          </div>
          <p className="text-sm text-ink-secondary mt-1 max-w-[62ch]">
            Security posture, independent check coverage, and active remediation triage across your domains.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            loading={refreshing}
            aria-label="Refresh workspace telemetry"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.65} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          <Link
            href="/dashboard/targets"
            className="inline-flex items-center justify-center gap-1.5 h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-ink-secondary" strokeWidth={1.65} aria-hidden="true" />
            <span>Verify domain</span>
          </Link>
          <Link
            href="/dashboard/scan-setup"
            className="inline-flex items-center justify-center gap-1.5 h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover active:scale-[0.98] transition-all duration-quick whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>New scan</span>
          </Link>
        </div>
      </div>

      {/* Interactive Scope & Window Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3.5 rounded-inner bg-rail border border-subtle">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-ink-muted">Window</span>
          <Tabs
            ariaLabel="Overview time window"
            idPrefix="overview-window"
            options={WINDOW_OPTIONS}
            value={timeWindow}
            onChange={onTimeWindowChange}
          />
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <label htmlFor={projectSelectId} className="text-xs font-medium text-ink-muted shrink-0">
            Project
          </label>
          <select
            id={projectSelectId}
            value={projectId}
            onChange={(e) => onProjectIdChange(e.target.value)}
            className="h-9 min-h-[44px] sm:min-h-[34px] max-w-[220px] px-2.5 rounded-control bg-code border border-strong text-[16px] md:text-xs font-medium text-ink-primary focus:outline-none focus:border-focus"
          >
            <option value="all">All projects ({projects.length})</option>
            {projects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}
