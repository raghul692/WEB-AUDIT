"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, FilterX, ShieldCheck } from "lucide-react";
import { formatEngineName } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import type { FindingItem, TriageQuickFilter } from "../types";

export interface PriorityTriagePanelProps {
  readonly findings: readonly FindingItem[];
  readonly totalOpenCount: number;
  readonly filter: TriageQuickFilter;
  readonly onFilterChange: (next: TriageQuickFilter) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ value: TriageQuickFilter; label: string }> = [
  { value: "all_open", label: "All open" },
  { value: "critical_high", label: "Critical & High" },
  { value: "confirmed", label: "Confirmed" },
  { value: "needs_review", label: "Needs review" },
];

function formatWorkflowLabel(status: string): string {
  return status.replace(/_/g, " ");
}

export function PriorityTriagePanel({
  findings,
  totalOpenCount,
  filter,
  onFilterChange,
}: PriorityTriagePanelProps) {
  const visibleItems = findings.slice(0, 7);

  return (
    <section
      aria-labelledby="triage-heading"
      className="rounded-inner bg-sheet border border-subtle p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="triage-heading" className="font-display text-base font-semibold text-ink-primary">
            Priority Triage Queue
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Ranked by severity across active workspace targets
          </p>
        </div>

        <Link
          href="/dashboard/findings"
          className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline tabular-nums"
        >
          <span>View all {totalOpenCount}</span>
          <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      <Tabs
        ariaLabel="Filter priority findings"
        idPrefix="triage-filter"
        options={FILTER_OPTIONS}
        value={filter}
        onChange={onFilterChange}
      />

      {visibleItems.length === 0 ? (
        filter !== "all_open" && totalOpenCount > 0 ? (
          <EmptyState
            icon={FilterX}
            title="No findings match this filter"
            description="Reset the triage filter to review all open findings across your workspace."
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => onFilterChange("all_open")}>
                Reset filter
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={ShieldCheck}
            title="No open priority issues"
            description="Launch a bounded public audit or verify a target domain to begin deterministic finding triage."
            action={
              <Link
                href="/dashboard/scan-setup"
                className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
              >
                Configure scan
              </Link>
            }
          />
        )
      ) : (
        <ul role="list" className="divide-y divide-subtle rounded-control border border-subtle bg-code">
          {visibleItems.map((finding) => (
            <li key={finding.id}>
              <Link
                href={`/dashboard/findings/${finding.id}`}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-elevated transition-colors duration-quick"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <VerificationBadge verification={finding.verification} />
                    {finding.engine && (
                      <span className="text-[11.5px] text-ink-secondary">
                        {formatEngineName(finding.engine)}
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-medium text-ink-primary truncate">
                    {finding.title}
                  </div>
                  <div className="font-mono text-xs text-ink-muted truncate">
                    {finding.rule_id} · {finding.affected_asset}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] font-medium text-ink-secondary capitalize">
                    {formatWorkflowLabel(finding.status)}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
