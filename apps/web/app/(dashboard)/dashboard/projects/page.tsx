"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FolderKanban, Globe, Plus, Search, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateShort, normalizeList, pluralize } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MetricStrip } from "@/components/ui/metric-strip";
import { Modal } from "@/components/ui/modal";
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
import {
  computePortfolioMetrics,
  enrichProjectsPortfolio,
  type ProjectRecord,
  type ProjectScanRecord,
  type ProjectTargetRecord,
} from "@/features/projects/selectors";

type StatusFilter = "all" | "active" | "archived";
type ViewMode = "grid" | "table";
type SortField = "name" | "status" | "created_at";
const PAGE_SIZE = 15;

export default function DashboardProjectsPage() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [targets, setTargets] = useState<ProjectTargetRecord[]>([]);
  const [scans, setScans] = useState<ProjectScanRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const loadPortfolio = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const [projRes, tgtRes, scanRes] = await Promise.allSettled([
        apiJson<unknown>("/api/v1/projects"),
        apiJson<unknown>("/api/v1/targets?limit=100"),
        apiJson<unknown>("/api/v1/scans?limit=50"),
      ]);
      if (projRes.status !== "fulfilled") {
        throw projRes.reason instanceof Error
          ? projRes.reason
          : new Error("Failed to load projects.");
      }
      setProjects(normalizeList<ProjectRecord>(projRes.value));
      setTargets(
        tgtRes.status === "fulfilled" ? normalizeList<ProjectTargetRecord>(tgtRes.value) : []
      );
      setScans(
        scanRes.status === "fulfilled" ? normalizeList<ProjectScanRecord>(scanRes.value) : []
      );
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPortfolio(false);
  }, [loadPortfolio]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setError("");
    setCreating(true);
    try {
      await apiJson("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), description: description.trim() }),
      });
      setName("");
      setDescription("");
      setModalOpen(false);
      await loadPortfolio(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  }

  const enriched = useMemo(
    () => enrichProjectsPortfolio(projects, targets, scans),
    [projects, targets, scans]
  );

  const metrics = useMemo(
    () => computePortfolioMetrics(enriched, targets),
    [enriched, targets]
  );

  const filtered = enriched.filter((p) => {
    if (statusFilter !== "all" && p.status.toLowerCase() !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.slug.toLowerCase().includes(q) ||
      (p.primaryDomain || "").toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered].sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortField === "name") return a.name.localeCompare(b.name) * dir;
    if (sortField === "status") return a.status.localeCompare(b.status) * dir;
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
    setStatusFilter("all");
    setSearch("");
    setPage(1);
  }

  const statusTabs = [
    { value: "all" as const, label: "All", badge: projects.length },
    { value: "active" as const, label: "Active", badge: metrics.activeProjects },
    {
      value: "archived" as const,
      label: "Archived",
      badge: projects.length - metrics.activeProjects,
    },
  ];

  const chips: AppliedFilterChip[] = [
    ...(statusFilter !== "all"
      ? [{ key: "status", label: `Status: ${statusFilter}`, onRemove: () => { setStatusFilter("all"); setPage(1); } }]
      : []),
    ...(search.trim()
      ? [{ key: "q", label: `Search: ${search.trim()}`, onRemove: () => { setSearch(""); setPage(1); } }]
      : []),
  ];

  if (loading) {
    return <DirectorySkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        subtitle="Isolate target domains, scope rules, scan history, and verification tokens per application boundary."
        badge={`${projects.length} total`}
        syncedAt={syncedAt}
        refreshing={refreshing}
        onRefresh={() => void loadPortfolio(true)}
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Add project</span>
          </Button>
        }
      />

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadPortfolio(false)}>
            Retry
          </Button>
        </div>
      )}

      <MetricStrip
        ariaLabel="Projects portfolio telemetry"
        items={[
          {
            label: "Active Projects",
            value: metrics.activeProjects,
            hint: `${metrics.totalProjects} total registered`,
          },
          {
            label: "Verified Origins",
            value: `${metrics.verifiedTargets} / ${metrics.totalTargets}`,
            tone: "verified",
            progressPct:
              metrics.totalTargets > 0
                ? (metrics.verifiedTargets / metrics.totalTargets) * 100
                : 0,
            hint: "Deep audit eligible hosts",
          },
          {
            label: "Mean Latest Posture",
            value:
              metrics.meanPosture !== null ? `${metrics.meanPosture.toFixed(0)} / 100` : "N/A",
            tone: "accent",
            progressPct: metrics.meanPosture,
            hint: "Across projects with scored runs",
          },
          {
            label: "Recent Scan Runs",
            value: scans.length,
            hint: "Telemetry linked per target origin",
          },
        ]}
      />

      {/* Frosted Tactical Filter Toolbar */}
      <div className="rounded-inner glass-instrument border border-subtle p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Tabs
              ariaLabel="Project status filter"
              idPrefix="projects-status"
              options={statusTabs}
              value={statusFilter}
              onChange={(next) => {
                setStatusFilter(next);
                setPage(1);
              }}
            />

            <Tabs
              ariaLabel="Projects view mode"
              idPrefix="projects-view"
              options={[
                { value: "grid" as const, label: "Cards" },
                { value: "table" as const, label: "Table" },
              ]}
              value={viewMode}
              onChange={setViewMode}
            />
          </div>

          <div className="relative w-full sm:w-64">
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
              placeholder="Filter projects or domains..."
              aria-label="Filter projects"
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] pl-9 pr-3 rounded-control bg-code border border-strong text-sm text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
            />
          </div>
        </div>
        <AppliedFilterChips chips={chips} onClearAll={resetFilters} />
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-inner border border-subtle bg-sheet">
          {projects.length === 0 ? (
            <TableEmptyNotice kind="no_data" entityLabel="projects" />
          ) : (
            <TableEmptyNotice
              kind="no_filter_match"
              entityLabel="projects"
              onResetFilters={resetFilters}
            />
          )}
        </div>
      ) : viewMode === "grid" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pageItems.map((p) => {
              const archived = p.status.toLowerCase() === "archived";
              return (
                <article
                  key={p.id}
                  className="rounded-inner bg-sheet border border-subtle hover:border-strong transition-colors duration-quick p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-control bg-code border border-subtle flex items-center justify-center text-accent shrink-0">
                          <FolderKanban className="w-4 h-4" strokeWidth={1.65} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={`/dashboard/projects/${p.id}`}
                            className="font-display text-base font-semibold text-ink-primary hover:text-accent hover:underline truncate block"
                          >
                            {p.name}
                          </Link>
                          <span className="font-mono text-[11px] text-ink-muted truncate block">
                            /{p.slug}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-tag border text-[11px] font-medium capitalize shrink-0 ${
                          archived
                            ? "text-ink-muted border-subtle bg-elevated"
                            : "text-status-verified-fg bg-status-verified-bg border-status-verified-border"
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>

                    <p className="text-xs text-ink-secondary line-clamp-2 min-h-[2.25rem]">
                      {p.description || "Isolated project boundary for domain verification and audit runs."}
                    </p>

                    <div className="rounded-control bg-code border border-subtle p-3 grid grid-cols-2 gap-3 tabular-nums">
                      <div>
                        <span className="text-[11px] text-ink-muted block">Latest Posture</span>
                        <span className="font-mono text-sm font-semibold text-ink-primary">
                          {p.latestPosture !== null ? `${p.latestPosture.toFixed(0)} / 100` : "N/A"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-ink-muted block">Coverage</span>
                        <span className="font-mono text-sm font-semibold text-status-verified-fg">
                          {p.latestCoverage !== null ? `${p.latestCoverage.toFixed(0)}%` : "N/A"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3 text-ink-secondary tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
                        {pluralize(p.targetCount, "origin")}
                      </span>
                      {p.verifiedTargetCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-status-verified-fg">
                          <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.65} aria-hidden="true" />
                          {p.verifiedTargetCount} verified
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <Link
                        href={`/dashboard/projects/${p.id}/targets`}
                        className="min-h-[32px] inline-flex items-center text-ink-secondary hover:text-ink-primary"
                      >
                        Targets
                      </Link>
                      <Link
                        href={`/dashboard/projects/${p.id}`}
                        className="min-h-[32px] inline-flex items-center gap-1 text-accent hover:underline font-medium"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="rounded-inner border border-subtle bg-sheet">
            <TablePagination
              page={safePage}
              pageSize={PAGE_SIZE}
              totalItems={sorted.length}
              onPageChange={setPage}
            />
          </div>
        </div>
      ) : (
        <div className="rounded-inner border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                <SortableHeader
                  label="Project"
                  active={sortField === "name"}
                  direction={sortDir}
                  onSort={() => toggleSort("name")}
                  className="py-2.5 px-4"
                />
                <th className="py-2.5 px-4">Origins</th>
                <th className="py-2.5 px-4">Posture / Cov</th>
                <SortableHeader
                  label="Status"
                  active={sortField === "status"}
                  direction={sortDir}
                  onSort={() => toggleSort("status")}
                  className="py-2.5 px-4"
                />
                <SortableHeader
                  label="Created"
                  active={sortField === "created_at"}
                  direction={sortDir}
                  onSort={() => toggleSort("created_at")}
                  className="py-2.5 px-4"
                />
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {pageItems.map((p) => (
                <tr key={p.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-3 px-4">
                    <Link
                      href={`/dashboard/projects/${p.id}`}
                      className="min-h-[24px] inline-flex items-center font-medium text-ink-primary hover:text-accent hover:underline"
                    >
                      {p.name}
                    </Link>
                    <div className="font-mono text-xs text-ink-muted">{p.slug}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-secondary tabular-nums">
                    {p.verifiedTargetCount}/{p.targetCount} verified
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">
                    <span className="text-ink-primary">
                      {p.latestPosture !== null ? `${p.latestPosture.toFixed(0)}/100` : "N/A"}
                    </span>
                    <span className="text-ink-muted"> · </span>
                    <span className="text-status-verified-fg">
                      {p.latestCoverage !== null ? `${p.latestCoverage.toFixed(0)}%` : "N/A"}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-tag border text-xs font-medium capitalize ${
                        p.status === "archived"
                          ? "text-ink-muted border-subtle bg-elevated"
                          : "text-status-verified-fg bg-status-verified-bg border-status-verified-border"
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-secondary tabular-nums">
                    {formatDateShort(p.created_at)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-3 text-xs">
                      <Link
                        href={`/dashboard/projects/${p.id}/targets`}
                        className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ink-secondary hover:text-ink-primary"
                      >
                        Targets
                      </Link>
                      <Link
                        href={`/dashboard/projects/${p.id}`}
                        className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-accent hover:underline font-medium"
                      >
                        Overview →
                      </Link>
                    </div>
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add project"
        description="Projects isolate target URLs, domain verification tokens, and audit findings."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-project-form" loading={creating}>
              Create project
            </Button>
          </>
        }
      >
        <form id="create-project-form" onSubmit={handleCreate} className="space-y-3.5">
          <Input
            label="Project name"
            required
            placeholder="e.g. Customer Portal"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            label="Description"
            placeholder="Storefront, checkout API, and account routes"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
