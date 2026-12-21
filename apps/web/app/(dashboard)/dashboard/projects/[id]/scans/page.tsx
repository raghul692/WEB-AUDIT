"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Activity, Play } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface ProjectDetail {
  id: string;
  name: string;
}

interface ScanRunItem {
  id: string;
  mode: string;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
  formula_version: string;
  created_at: string;
}

type StatusFilter = "all" | "running" | "completed" | "partial" | "failed";

const RUNNING_STATES = new Set([
  "queued",
  "validating",
  "discovering",
  "scanning",
  "normalizing",
  "reporting",
]);
const STOPPED_STATES = new Set(["failed", "cancelled", "rejected", "expired"]);

export default function ProjectScansPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [scans, setScans] = useState<ScanRunItem[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadScans = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [p, s] = await Promise.all([
        apiJson<ProjectDetail>(`/api/v1/projects/${projectId}`),
        apiJson<unknown>(`/api/v1/projects/${projectId}/scans`),
      ]);
      setProject(p);
      setScans(normalizeList<ScanRunItem>(s));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project scans.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadScans();
  }, [loadScans]);

  const filterTabs = [
    { id: "all" as const, label: "All", count: scans.length },
    {
      id: "running" as const,
      label: "Running",
      count: scans.filter((s) => RUNNING_STATES.has(s.state)).length,
    },
    {
      id: "completed" as const,
      label: "Completed",
      count: scans.filter((s) => s.state === "completed").length,
    },
    {
      id: "partial" as const,
      label: "Partial",
      count: scans.filter((s) => s.state === "completed_with_warnings").length,
    },
    {
      id: "failed" as const,
      label: "Failed / Stopped",
      count: scans.filter((s) => STOPPED_STATES.has(s.state)).length,
    },
  ];

  const visible = scans.filter((s) => {
    if (filter === "all") return true;
    if (filter === "running") return RUNNING_STATES.has(s.state);
    if (filter === "completed") return s.state === "completed";
    if (filter === "partial") return s.state === "completed_with_warnings";
    return STOPPED_STATES.has(s.state);
  });

  const subnav = buildProjectSubnav(projectId, { scans: scans.length });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/dashboard/projects/${projectId}`}
                className="text-xs text-ink-secondary hover:text-ink-primary"
              >
                ← {project?.name || "Project"}
              </Link>
              <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-muted">
                Project-scoped
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
              Project scans
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Audit run ledger scoped to this project with independent coverage and Security Posture Index metrics.
            </p>
          </div>
          <Link
            href="/dashboard/scan-setup"
            className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center gap-1.5 transition-colors duration-quick"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New scan</span>
          </Link>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadScans()}>
            Retry
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-subtle">
        <div
          role="tablist"
          aria-label="Project scan status filter"
          className="inline-flex p-0.5 rounded-control bg-sheet border border-subtle overflow-x-auto max-w-full"
        >
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filter === t.id}
              onClick={() => setFilter(t.id)}
              className={`h-8 min-h-11 sm:min-h-8 px-3 rounded-tag text-xs whitespace-nowrap tabular-nums transition-colors duration-quick ${
                filter === t.id
                  ? "bg-interactive text-ink-primary font-medium"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {t.label} ({t.count})
            </button>
          ))}
        </div>
        <span className="text-xs text-ink-muted tabular-nums shrink-0">{visible.length} runs</span>
      </div>

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No project scans match this filter"
          description="Launch a bounded website audit to inspect engine coverage and Security Posture Index."
          action={
            <Link
              href="/dashboard/scan-setup"
              className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
            >
              New scan
            </Link>
          }
        />
      ) : (
        <div className="rounded-inner border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Run ID</th>
                <th className="py-2.5 px-4">Mode</th>
                <th className="py-2.5 px-4 text-right">Coverage</th>
                <th className="py-2.5 px-4 text-right">Posture Index</th>
                <th className="py-2.5 px-4 text-right">Formula</th>
                <th className="py-2.5 px-4 text-right">Started (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {visible.map((s) => (
                <tr key={s.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-3 px-4 text-xs text-ink-secondary capitalize">
                    {s.state.replace(/_/g, " ")}
                  </td>
                  <td className="py-3 px-4">
                    <Link
                      href={`/dashboard/scan/${s.id}`}
                      className="font-mono text-xs text-ink-primary hover:text-accent hover:underline"
                    >
                      {s.id.slice(0, 8)}…
                    </Link>
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-secondary capitalize">{s.mode}</td>
                  <td className="py-3 px-4 text-right text-xs text-ink-primary tabular-nums">
                    {typeof s.coverage_pct === "number" ? `${s.coverage_pct}%` : "N/A"}
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-ink-primary tabular-nums">
                    {typeof s.risk_score === "number" ? `${s.risk_score} / 100` : "N/A"}
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-ink-muted tabular-nums">
                    {s.formula_version || "1.0.0"}
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-ink-secondary tabular-nums">
                    {formatDateUtc(s.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
