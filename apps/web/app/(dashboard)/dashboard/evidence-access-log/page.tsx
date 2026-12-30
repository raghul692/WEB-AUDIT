"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Download, RefreshCw, ScrollText } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { escapeCsvCell, formatDateUtc, normalizeList } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface EvidenceAccessEventItem {
  id: string;
  artifact_id: string | null;
  report_id: string | null;
  actor_id: string | null;
  actor_label: string;
  action: string;
  request_id: string | null;
  created_at: string;
}

export default function EvidenceAccessLogPage() {
  const [entries, setEntries] = useState<EvidenceAccessEventItem[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadLog = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiJson<unknown>("/api/v1/evidence/access-log?limit=100");
      setEntries(normalizeList<EvidenceAccessEventItem>(res));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evidence access log.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLog();
  }, [loadLog]);

  const actions = Array.from(new Set(entries.map((e) => e.action))).sort();
  const visible = entries.filter((entry) => !actionFilter || entry.action === actionFilter);

  function exportLogCsv() {
    const rows = [
      ["timestamp_utc", "actor_label", "actor_id", "action", "artifact_id", "report_id", "request_id"]
        .map(escapeCsvCell)
        .join(","),
      ...visible.map((r) =>
        [
          r.created_at,
          r.actor_label,
          r.actor_id || "",
          r.action,
          r.artifact_id || "",
          r.report_id || "",
          r.request_id || "",
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ].join("\n");
    downloadTextSafe(rows, "evidence-access-log.csv", "text/csv;charset=utf-8;");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard/audit-logs" className="text-xs text-ink-secondary hover:text-ink-primary">
            ← Workspace Audit Logs
          </Link>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
            Evidence Access Audit Log
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Append-only chain-of-custody record tracking who viewed, downloaded, or shared sanitized evidence artifacts and frozen reports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter evidence access action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary"
          >
            <option value="">All actions</option>
            {actions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" onClick={exportLogCsv} disabled={visible.length === 0}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadLog()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No evidence access events recorded yet"
          description="Events are logged automatically whenever a user views raw evidence artifacts or downloads a frozen PDF report."
        />
      ) : (
        <div className="rounded-outer panel-machined border border-subtle overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left text-xs">
            <thead>
              <tr className="bg-rail border-b border-subtle text-ink-muted">
                <th className="py-2.5 px-4 font-medium">Timestamp (UTC)</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Resource</th>
                <th className="py-2.5 px-4 font-medium">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {visible.map((entry) => (
                <tr key={entry.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-3 px-4 text-ink-muted tabular-nums">{formatDateUtc(entry.created_at)}</td>
                  <td className="py-3 px-4 text-ink-primary capitalize">{entry.actor_label.replace(/_/g, " ")}</td>
                  <td className="py-3 px-4 font-mono text-accent">{entry.action}</td>
                  <td className="py-3 px-4 font-mono text-ink-secondary">
                    {entry.report_id
                      ? `report:${entry.report_id.slice(0, 8)}`
                      : entry.artifact_id
                      ? `artifact:${entry.artifact_id.slice(0, 8)}`
                      : "workspace"}
                  </td>
                  <td className="py-3 px-4 font-mono text-ink-muted">
                    {entry.request_id ? entry.request_id.slice(0, 12) : "N/A"}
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
