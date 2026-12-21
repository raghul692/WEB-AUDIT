"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, formatScanStatus, normalizeList, pluralize } from "@/lib/api-utils";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import {
  AppliedFilterChips,
  SortableHeader,
  TableEmptyNotice,
  TablePagination,
  type AppliedFilterChip,
  type SortDirection,
} from "@/components/ui/data-table";

interface ScanRunItem {
  id: string;
  target_id: string;
  mode?: string | null;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
  formula_version: string;
  created_at: string;
}

type StatusFilter = "all" | "running" | "completed" | "partial" | "failed";
type SortField = "created_at" | "coverage_pct" | "risk_score" | "state";

const PAGE_SIZE = 15;

const ACTIVE_STATES = new Set([
  "queued",
  "validating",
  "discovering",
  "scanning",
  "normalizing",
  "reporting",
]);

const FAILED_STATES = new Set(["failed", "cancelled", "rejected", "expired"]);

function scanStateBadgeClass(state: string): string {
  if (state === "completed") {
    return "text-status-verified-fg bg-status-verified-bg border-status-verified-border";
  }
  if (FAILED_STATES.has(state)) {
    return "text-status-critical-fg bg-status-critical-bg border-status-critical-border";
  }
  if (ACTIVE_STATES.has(state)) {
    return "text-accent bg-accent-soft border-accent-border";
  }
  return "text-status-medium-fg bg-status-medium-bg border-status-medium-border";
}

function formatScanModeLabel(mode?: string | null): string {
  return (mode || "public").replace(/_/g, " ");
}

function matchesFilter(scan: ScanRunItem, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "running") return ACTIVE_STATES.has(scan.state);
  if (filter === "completed") return scan.state === "completed";
  if (filter === "partial") return scan.state === "completed_with_warnings" || scan.state === "partial";
  return FAILED_STATES.has(scan.state);
}

export default function ScansHistoryPage() {
  const [scans, setScans] = useState<ScanRunItem[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadScans() {
    setLoading(true);
    try {
      const res = await apiJson<unknown>("/api/v1/scans?limit=50");
      setScans(normalizeList<ScanRunItem>(res));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scan history");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadScans();
  }, []);

  const activeRun = scans.find((s) => ACTIVE_STATES.has(s.state));
  const filtered = scans.filter((s) => matchesFilter(s, filter));
  const sorted = [...filtered].sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortField === "coverage_pct") {
      return ((a.coverage_pct ?? -1) - (b.coverage_pct ?? -1)) * dir;
    }
    if (sortField === "risk_score") {
      return ((a.risk_score ?? -1) - (b.risk_score ?? -1)) * dir;
    }
    if (sortField === "state") {
      return a.state.localeCompare(b.state) * dir;
    }
    return a.created_at.localeCompare(b.created_at) * dir;
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function toggleSort(next: SortField) {
    if (sortField === next) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(next);
      setSortDir(next === "created_at" ? "desc" : "asc");
    }
    setPage(1);
  }

  const filterTabs = [
    { value: "all" as const, label: "All", badge: scans.length },
    { value: "running" as const, label: "Running", badge: scans.filter((s) => ACTIVE_STATES.has(s.state)).length },
    { value: "completed" as const, label: "Completed", badge: scans.filter((s) => s.state === "completed").length },
    { value: "partial" as const, label: "Partial", badge: scans.filter((s) => s.state === "completed_with_warnings" || s.state === "partial").length },
    { value: "failed" as const, label: "Failed / Stopped", badge: scans.filter((s) => FAILED_STATES.has(s.state)).length },
  ];

  const chips: AppliedFilterChip[] =
    filter !== "all"
      ? [{ key: "status", label: `Status: ${filter}`, onRemove: () => { setFilter("all"); setPage(1); } }]
      : [];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">
            Scans
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Monitor active runs, inspect engine coverage, and compare historical results.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {scans[0] && (
            <Link
              href={`/dashboard/scan/${scans[0].id}/compare`}
              className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
            >
              Compare runs
            </Link>
          )}
          <Link
            href="/dashboard/scan-setup"
            className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-md bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center gap-1.5 transition-colors duration-quick"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New scan</span>
          </Link>
        </div>
      </section>

      {activeRun && (
        <div className="rounded-lg bg-sheet border border-accent-border px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="px-2 py-0.5 rounded bg-accent-soft border border-accent-border text-xs font-medium text-accent">
              Running
            </span>
            <span className="text-sm text-ink-primary truncate">
              <span className="font-mono text-xs text-accent">{activeRun.id.slice(0, 8)}</span>
              {" · "}
              <span className="capitalize">{formatScanModeLabel(activeRun.mode)}</span>
              {" · "}
              <span className="text-ink-secondary">{formatScanStatus(activeRun.state)}</span>
            </span>
          </div>
          <Link
            href={`/dashboard/scan/${activeRun.id}`}
            className="min-h-[44px] sm:min-h-[28px] inline-flex items-center text-sm font-medium text-accent hover:underline"
          >
            Inspect run →
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadScans}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      <div className="space-y-2.5 pb-3 border-b border-subtle">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            ariaLabel="Scan status filter"
            idPrefix="scans-status"
            options={filterTabs}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setPage(1);
            }}
          />
          <span className="text-xs text-ink-muted tabular-nums shrink-0">
            {pluralize(sorted.length, "run")}
          </span>
        </div>
        <AppliedFilterChips chips={chips} onClearAll={() => { setFilter("all"); setPage(1); }} />
      </div>

      {loading ? (
        <TableRowsSkeleton rows={6} />
      ) : sorted.length === 0 ? (
        <div className="rounded-lg border border-subtle bg-sheet">
          {scans.length === 0 ? (
            <TableEmptyNotice kind="no_data" entityLabel="scan runs" />
          ) : (
            <TableEmptyNotice
              kind="no_filter_match"
              entityLabel="scan runs"
              onResetFilters={() => { setFilter("all"); setPage(1); }}
            />
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-subtle bg-sheet overflow-x-auto">
          <table role="grid" className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                <SortableHeader
                  label="Status"
                  active={sortField === "state"}
                  direction={sortDir}
                  onSort={() => toggleSort("state")}
                  className="py-2.5 px-4"
                />
                <th className="py-2.5 px-4">Run ID</th>
                <th className="py-2.5 px-4">Mode</th>
                <SortableHeader
                  label="Coverage"
                  active={sortField === "coverage_pct"}
                  direction={sortDir}
                  onSort={() => toggleSort("coverage_pct")}
                  className="py-2.5 px-4"
                />
                <SortableHeader
                  label="Security Posture Index"
                  active={sortField === "risk_score"}
                  direction={sortDir}
                  onSort={() => toggleSort("risk_score")}
                  className="py-2.5 px-4"
                />
                <th className="py-2.5 px-4 text-right">Formula</th>
                <SortableHeader
                  label="Started"
                  active={sortField === "created_at"}
                  direction={sortDir}
                  onSort={() => toggleSort("created_at")}
                  className="py-2.5 px-4"
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {pageItems.map((s) => (
                <tr
                  key={s.id}
                  className="hover:bg-interactive/60 transition-colors duration-quick"
                >
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded border text-xs font-medium whitespace-nowrap ${scanStateBadgeClass(
                        s.state
                      )}`}
                    >
                      {formatScanStatus(s.state)}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                    <Link
                      href={`/dashboard/scan/${s.id}`}
                      className="min-h-[24px] inline-flex items-center text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
                    >
                      {s.id.slice(0, 8)}…
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-secondary capitalize">
                    {formatScanModeLabel(s.mode)}
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-primary tabular-nums">
                    {typeof s.coverage_pct === "number" ? `${s.coverage_pct.toFixed(1)}%` : "N/A"}
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-primary tabular-nums">
                    {typeof s.risk_score === "number" ? s.risk_score.toFixed(1) : "N/A"}
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-muted text-right tabular-nums font-mono">
                    {s.formula_version ? `v${s.formula_version.replace(/^v/i, "")}` : "N/A"}
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-muted tabular-nums whitespace-nowrap">
                    {formatDateUtc(s.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <TablePagination
            page={safePage}
            pageSize={PAGE_SIZE}
            totalItems={sorted.length}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
