"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateShort, normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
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

interface ProjectItem {
  id: string;
  name: string;
  slug: string;
  description?: string;
  status: string;
  created_at: string;
}

type StatusFilter = "all" | "active" | "archived";
type SortField = "name" | "status" | "created_at";
const PAGE_SIZE = 15;

export default function DashboardProjectsPage() {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiJson<unknown>("/api/v1/projects");
      setProjects(normalizeList<ProjectItem>(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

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
      await loadProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  }

  const filtered = projects.filter((p) => {
    if (statusFilter !== "all" && p.status.toLowerCase() !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.slug.toLowerCase().includes(q) ||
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
    { value: "active" as const, label: "Active", badge: projects.filter((p) => p.status.toLowerCase() !== "archived").length },
    { value: "archived" as const, label: "Archived", badge: projects.filter((p) => p.status.toLowerCase() === "archived").length },
  ];

  const chips: AppliedFilterChip[] = [
    ...(statusFilter !== "all" ? [{ key: "status", label: `Status: ${statusFilter}`, onRemove: () => { setStatusFilter("all"); setPage(1); } }] : []),
    ...(search.trim() ? [{ key: "q", label: `Search: ${search.trim()}`, onRemove: () => { setSearch(""); setPage(1); } }] : []),
  ];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">Projects</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Manage verified domains, scope rules, scan history, and project governance.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add project</span>
        </Button>
      </section>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadProjects()}>
            Retry
          </Button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="space-y-2.5 pb-3.5 border-b border-subtle">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter projects..."
              aria-label="Filter projects"
              className="w-full h-9 min-h-11 sm:min-h-9 pl-9 pr-3 rounded-control bg-code border border-strong text-sm text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
            />
          </div>
        </div>
        <AppliedFilterChips chips={chips} onClearAll={resetFilters} />
      </div>

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : sorted.length === 0 ? (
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
                <th className="py-2.5 px-4">Slug</th>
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
                    {p.description && (
                      <div className="text-xs text-ink-muted truncate max-w-md">{p.description}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-ink-secondary">{p.slug}</td>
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
                        className="min-h-11 sm:min-h-8 inline-flex items-center text-ink-secondary hover:text-ink-primary"
                      >
                        Targets
                      </Link>
                      <Link
                        href={`/dashboard/projects/${p.id}`}
                        className="min-h-11 sm:min-h-8 inline-flex items-center text-accent hover:underline font-medium"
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
