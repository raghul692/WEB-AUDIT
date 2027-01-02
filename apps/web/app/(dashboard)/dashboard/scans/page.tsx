"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Play, Search } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateShort, formatDateUtc, formatScanStatus, normalizeList, pluralize } from "@/lib/api-utils";
import { ActiveScanMonitor } from "@/features/dashboard-overview/components/active-scan-monitor";
import type { ScanStatusSnapshot } from "@/features/dashboard-overview/types";
import { Button } from "@/components/ui/button";
import { ScanStageRailAsset } from "@/components/ui/instrument-assets";
import { MetricStrip } from "@/components/ui/metric-strip";
import { PageHeader } from "@/components/ui/page-header";
import { DirectorySkeleton } from "@/components/ui/skeleton";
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
  mode: string;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
  formula_version?: string;
  created_at: string;
}

interface TargetItem {
  id: string;
  domain: string;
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

function average(nums: readonly number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export default function ScansHistoryPage() {
  const [scans, setScans] = useState<ScanRunItem[]>([]);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [activeStatus, setActiveStatus] = useState<ScanStatusSnapshot | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadScans = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [scansRes, targetsRes] = await Promise.allSettled([
        apiJson<unknown>("/api/v1/scans?limit=50"),
        apiJson<unknown>("/api/v1/targets?limit=50"),
      ]);
      if (scansRes.status !== "fulfilled") {
        throw scansRes.reason instanceof Error
          ? scansRes.reason
          : new Error("Failed to load scan history");
      }
      setScans(normalizeList<ScanRunItem>(scansRes.value));
      setTargets(
        targetsRes.status === "fulfilled" ? normalizeList<TargetItem>(targetsRes.value) : []
      );
      setSyncedAt(new Date().toISOString());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scan history");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadScans(false);
  }, [loadScans]);

  const activeRun = scans.find((s) => ACTIVE_STATES.has(s.state));
  const activeRunId = activeRun?.id ?? null;

  useEffect(() => {
    if (!activeRunId) {
      setActiveStatus(null);
      return;
    }
    let cancelled = false;
    async function poll() {
      try {
        const snapshot = await apiJson<ScanStatusSnapshot>(`/api/v1/scans/${activeRunId}/status`);
        if (!cancelled) setActiveStatus(snapshot);
      } catch {
        // Keep last live snapshot on transient poll errors.
      }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeRunId]);

  const targetById = new Map(targets.map((t) => [t.id, t.domain]));
  const scoredRuns = scans.filter((s) => typeof s.risk_score === "number");
  const coveredRuns = scans.filter((s) => typeof s.coverage_pct === "number");
  const meanPosture = average(scoredRuns.map((s) => s.risk_score as number));
  const meanCoverage = average(coveredRuns.map((s) => s.coverage_pct as number));
  const completedCount = scans.filter((s) => s.state === "completed").length;

  const filtered = scans.filter((s) => {
    if (!matchesFilter(s, filter)) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const domain = (targetById.get(s.target_id) || "").toLowerCase();
    return s.id.toLowerCase().includes(q) || domain.includes(q) || s.mode.toLowerCase().includes(q);
  });

  const sorted = [...filtered].sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortField === "coverage_pct") return ((a.coverage_pct ?? -1) - (b.coverage_pct ?? -1)) * dir;
    if (sortField === "risk_score") return ((a.risk_score ?? -1) - (b.risk_score ?? -1)) * dir;
    if (sortField === "state") return a.state.localeCompare(b.state) * dir;
    return a.created_at.localeCompare(b.created_at) * dir;
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function toggleSort(next: SortField) {
    if (sortField === next) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortField(next);
      setSortDir(next === "created_at" ? "desc" : "asc");
    }
    setPage(1);
  }

  function resetFilters() {
    setFilter("all");
    setSearch("");
    setPage(1);
  }

  const filterTabs = [
    { value: "all" as const, label: "All", badge: scans.length },
    { value: "running" as const, label: "Running", badge: scans.filter((s) => ACTIVE_STATES.has(s.state)).length },
    { value: "completed" as const, label: "Completed", badge: completedCount },
    { value: "partial" as const, label: "Partial", badge: scans.filter((s) => s.state === "completed_with_warnings" || s.state === "partial").length },
    { value: "failed" as const, label: "Failed / Stopped", badge: scans.filter((s) => FAILED_STATES.has(s.state)).length },
  ];

  const chips: AppliedFilterChip[] = [
    ...(filter !== "all" ? [{ key: "status", label: `Status: ${filter}`, onRemove: () => { setFilter("all"); setPage(1); } }] : []),
    ...(search.trim() ? [{ key: "q", label: `Search: ${search.trim()}`, onRemove: () => { setSearch(""); setPage(1); } }] : []),
  ];

  if (loading) {
    return <DirectorySkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scans"
        subtitle="Monitor active pipeline execution, inspect engine coverage, and compare historical baselines."
        badge={`${scans.length} runs`}
        syncedAt={syncedAt}
        refreshing={refreshing}
        onRefresh={() => void loadScans(true)}
        actions={
          <>
            {scans[0] && (
              <Link
                href={`/dashboard/scan/${scans[0].id}/compare`}
                className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
              >
                Compare runs
              </Link>
            )}
            <Link
              href="/dashboard/scan-setup"
              className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center gap-1.5 transition-colors duration-quick"
            >
              <Play className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>New scan</span>
            </Link>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadScans(false)}>
            Retry
          </Button>
        </div>
      )}

      {activeRun && (
        <ActiveScanMonitor
          scan={activeRun}
          status={activeStatus}
          targetDomain={targetById.get(activeRun.target_id) || activeRun.id.slice(0, 8)}
        />
      )}

      <MetricStrip
        ariaLabel="Scan execution summary"
        items={[
          { label: "Total Scan Runs", value: scans.length, hint: "Public + authorized deep runs" },
          {
            label: "Completed Cleanly",
            value: completedCount,
            tone: "verified",
            hint: "Deterministic reports sealed",
          },
          {
            label: "Mean Posture Index",
            value: meanPosture !== null ? `${meanPosture.toFixed(0)} / 100` : "N/A",
            tone: "accent",
            progressPct: meanPosture,
            hint: "0–100 · higher is healthier",
          },
          {
            label: "Mean Check Coverage",
            value: meanCoverage !== null ? `${meanCoverage.toFixed(0)}%` : "N/A",
            tone: "verified",
            progressPct: meanCoverage,
            hint: "Not tested never inflates score",
          },
        ]}
      />

      <div className="rounded-outer panel-machined border border-subtle p-3.5 space-y-2.5">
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

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search
                className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.65}
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by domain or run..."
                aria-label="Filter scan runs"
                className="w-full h-9 min-h-[44px] sm:min-h-[36px] pl-9 pr-3 rounded-control bg-code border border-strong text-[16px] md:text-sm text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
              />
            </div>
            <span className="text-xs text-ink-muted tabular-nums shrink-0">
              {pluralize(sorted.length, "run")}
            </span>
          </div>
        </div>
        <AppliedFilterChips chips={chips} onClearAll={resetFilters} />
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-inner border border-subtle bg-sheet">
          {scans.length === 0 ? (
            <TableEmptyNotice kind="no_data" entityLabel="scan runs" />
          ) : (
            <TableEmptyNotice
              kind="no_filter_match"
              entityLabel="scan runs"
              onResetFilters={resetFilters}
            />
          )}
        </div>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {pageItems.map((s) => {
              const domain = targetById.get(s.target_id) || s.id.slice(0, 8);
              return (
                <Link
                  key={s.id}
                  href={`/dashboard/scan/${s.id}`}
                  className="block rounded-inner border border-subtle bg-sheet p-4 space-y-3 hover:border-strong transition-colors duration-quick"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-sm font-semibold text-ink-primary truncate">
                        {domain}
                      </div>
                      <div className="font-mono text-xs text-ink-muted">
                        {s.id.slice(0, 8)} · {formatScanModeLabel(s.mode)}
                      </div>
                    </div>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-tag border text-xs font-medium shrink-0 ${scanStateBadgeClass(
                        s.state
                      )}`}
                    >
                      {formatScanStatus(s.state)}
                    </span>
                  </div>
                  <ScanStageRailAsset state={s.state} />
                  <div className="flex items-center justify-between text-xs tabular-nums text-ink-secondary">
                    <span>
                      Posture:{" "}
                      <strong className="font-mono text-ink-primary">
                        {typeof s.risk_score === "number" ? s.risk_score.toFixed(0) : "N/A"}
                      </strong>
                    </span>
                    <span>
                      Coverage:{" "}
                      <strong className="font-mono text-status-verified-fg">
                        {typeof s.coverage_pct === "number" ? `${s.coverage_pct.toFixed(0)}%` : "N/A"}
                      </strong>
                    </span>
                    <span className="text-ink-muted">{formatDateShort(s.created_at)}</span>
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="hidden md:block rounded-inner border border-subtle bg-sheet overflow-x-auto">
            <table role="grid" className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                  <SortableHeader
                    label="Status"
                    active={sortField === "state"}
                    direction={sortDir}
                    onSort={() => toggleSort("state")}
                    className="py-2.5 px-4"
                  />
                  <th className="py-2.5 px-4">Origin &amp; Run ID</th>
                  <th className="py-2.5 px-4 w-32">Pipeline</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <SortableHeader
                    label="Coverage"
                    active={sortField === "coverage_pct"}
                    direction={sortDir}
                    onSort={() => toggleSort("coverage_pct")}
                    className="py-2.5 px-4"
                  />
                  <SortableHeader
                    label="Posture"
                    active={sortField === "risk_score"}
                    direction={sortDir}
                    onSort={() => toggleSort("risk_score")}
                    className="py-2.5 px-4"
                  />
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
                {pageItems.map((s) => {
                  const domain = targetById.get(s.target_id);
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-elevated transition-colors duration-quick"
                    >
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-tag border text-xs font-medium whitespace-nowrap ${scanStateBadgeClass(
                            s.state
                          )}`}
                        >
                          {formatScanStatus(s.state)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <Link
                          href={`/dashboard/scan/${s.id}`}
                          className="min-h-[24px] inline-flex items-center font-mono text-xs font-medium text-accent hover:underline"
                        >
                          {domain || s.id.slice(0, 8)}
                        </Link>
                        {domain && (
                          <div className="font-mono text-[11px] text-ink-muted">{s.id.slice(0, 8)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <ScanStageRailAsset state={s.state} />
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-secondary capitalize">
                        {formatScanModeLabel(s.mode)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-status-verified-fg tabular-nums">
                        {typeof s.coverage_pct === "number" ? `${s.coverage_pct.toFixed(1)}%` : "N/A"}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-ink-primary tabular-nums">
                        {typeof s.risk_score === "number" ? `${s.risk_score.toFixed(0)} / 100` : "N/A"}
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted tabular-nums whitespace-nowrap">
                        {formatDateUtc(s.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TablePagination
              page={safePage}
              pageSize={PAGE_SIZE}
              totalItems={sorted.length}
              onPageChange={setPage}
            />
          </div>
        </>
      )}
    </div>
  );
}
