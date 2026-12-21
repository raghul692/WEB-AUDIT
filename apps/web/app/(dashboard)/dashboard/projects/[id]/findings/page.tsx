"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Search, ShieldAlert } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface ProjectDetail {
  id: string;
  name: string;
}

interface FindingItem {
  id: string;
  rule_id: string;
  category: string;
  severity: string;
  verification: string;
  status: string;
  title: string;
  affected_asset: string;
  created_at?: string;
}

type SeverityTab = "all" | "critical" | "high" | "medium" | "low" | "info";

export default function ProjectFindingsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [severityTab, setSeverityTab] = useState<SeverityTab>("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadFindings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [p, f] = await Promise.all([
        apiJson<ProjectDetail>(`/api/v1/projects/${projectId}`),
        apiJson<unknown>(`/api/v1/projects/${projectId}/findings`),
      ]);
      setProject(p);
      setFindings(normalizeList<FindingItem>(f));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project findings.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadFindings();
  }, [loadFindings]);

  const severityTabs = [
    { id: "all" as const, label: "All", count: findings.length },
    {
      id: "critical" as const,
      label: "Critical",
      count: findings.filter((f) => f.severity === "critical").length,
    },
    {
      id: "high" as const,
      label: "High",
      count: findings.filter((f) => f.severity === "high").length,
    },
    {
      id: "medium" as const,
      label: "Medium",
      count: findings.filter((f) => f.severity === "medium").length,
    },
    {
      id: "low" as const,
      label: "Low",
      count: findings.filter((f) => f.severity === "low").length,
    },
    {
      id: "info" as const,
      label: "Informational",
      count: findings.filter((f) => ["info", "informational"].includes(f.severity)).length,
    },
  ];

  const visible = findings.filter((f) => {
    if (severityTab !== "all") {
      if (severityTab === "info") {
        if (!["info", "informational"].includes(f.severity)) return false;
      } else if (f.severity !== severityTab) {
        return false;
      }
    }
    if (statusFilter !== "all" && f.status !== statusFilter) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      f.title.toLowerCase().includes(q) ||
      f.rule_id.toLowerCase().includes(q) ||
      f.affected_asset.toLowerCase().includes(q)
    );
  });

  const subnav = buildProjectSubnav(projectId, { findings: findings.length });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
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
            Project findings
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5">
            All audit observations detected across verified and public targets within this project.
          </p>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadFindings()}>
            Retry
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Severity filter"
          className="inline-flex p-0.5 rounded-control bg-sheet border border-subtle overflow-x-auto max-w-full"
        >
          {severityTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={severityTab === t.id}
              onClick={() => setSeverityTab(t.id)}
              className={`h-8 min-h-11 sm:min-h-8 px-3 rounded-tag text-xs whitespace-nowrap tabular-nums transition-colors duration-quick ${
                severityTab === t.id
                  ? "bg-interactive text-ink-primary font-medium"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {t.label} ({t.count})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Filter project findings"
              placeholder="Search rule or asset…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 min-h-11 sm:min-h-9 pl-8 pr-3 rounded-control bg-code border border-strong text-xs text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
            />
          </div>
          <select
            aria-label="Workflow status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 min-h-11 sm:min-h-9 px-2.5 rounded-control bg-code border border-strong text-xs text-ink-primary focus:border-focus"
          >
            <option value="all">All workflow states</option>
            <option value="new">New</option>
            <option value="triaged">Triaged</option>
            <option value="in_progress">In progress</option>
            <option value="fixed_pending_verification">Fixed pending retest</option>
            <option value="resolved">Resolved</option>
            <option value="accepted_risk">Risk accepted</option>
            <option value="false_positive">False positive</option>
            <option value="reopened">Reopened</option>
          </select>
        </div>
      </div>

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="No findings match the current filter"
          description="No findings: review coverage; do not infer absence of risk."
        />
      ) : (
        <div className="rounded-inner border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Finding</th>
                <th className="py-2.5 px-4">Verification</th>
                <th className="py-2.5 px-4">Workflow</th>
                <th className="py-2.5 px-4">Affected asset</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {visible.map((f) => (
                <tr key={f.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-3 px-4">
                    <SeverityBadge severity={f.severity} />
                  </td>
                  <td className="py-3 px-4">
                    <Link
                      href={`/dashboard/findings/${f.id}`}
                      className="font-medium text-ink-primary hover:text-accent hover:underline block"
                    >
                      {f.title}
                    </Link>
                    <div className="text-xs text-ink-muted">
                      <span className="font-mono">{f.rule_id}</span> · {f.category}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <VerificationBadge verification={f.verification} />
                  </td>
                  <td className="py-3 px-4 text-xs text-ink-secondary capitalize">
                    {f.status.replace(/_/g, " ")}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-ink-secondary max-w-xs truncate">
                    {f.affected_asset}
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
