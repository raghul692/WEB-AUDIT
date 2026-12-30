"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Download, RefreshCw, Shield } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { escapeCsvCell, formatDateUtc, normalizeList } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface AuditLogItem {
  id: string;
  action: string;
  resource_type: string;
  resource_id?: string;
  actor_id?: string;
  created_at: string;
}

function isAccessLog(l: AuditLogItem): boolean {
  return l.action.includes("member") || l.action.includes("auth") || l.action.includes("key");
}

function isScanLog(l: AuditLogItem): boolean {
  return l.resource_type === "scan" || l.resource_type === "target" || l.action.includes("scan");
}

function isReportLog(l: AuditLogItem): boolean {
  return l.resource_type === "report" || l.action.includes("delete") || l.action.includes("export");
}

export default function WorkspaceAuditLogPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [tab, setTab] = useState<"all" | "access" | "scans" | "reports">("all");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const raw = await apiJson<unknown>("/api/v1/audit-logs?limit=50");
      setLogs(normalizeList<AuditLogItem>(raw));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load audit logs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const accessCount = logs.filter(isAccessLog).length;
  const scansCount = logs.filter(isScanLog).length;
  const reportsCount = logs.filter(isReportLog).length;

  const visible = logs.filter((l) => {
    if (tab === "access") return isAccessLog(l);
    if (tab === "scans") return isScanLog(l);
    if (tab === "reports") return isReportLog(l);
    return true;
  });

  function exportCsv() {
    const csv = [
      "id,action,resource_type,resource_id,created_at",
      ...visible.map((l) =>
        [
          escapeCsvCell(l.id),
          escapeCsvCell(l.action),
          escapeCsvCell(l.resource_type),
          escapeCsvCell(l.resource_id || ""),
          escapeCsvCell(l.created_at),
        ].join(",")
      ),
    ].join("\n");
    downloadTextSafe(csv, "workspace-audit-logs.csv", "text/csv;charset=utf-8;");
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Workspace Audit Log &amp; Data Lifecycle
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Tamper-evident 365-day governance trail and deletion tombstone receipts scoped by PostgreSQL RLS.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/evidence-access-log"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Evidence Access Log
          </Link>
          <Link
            href="/dashboard/settings"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Workspace Settings
          </Link>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={visible.length === 0}>
            <Download className="w-4 h-4" aria-hidden="true" />
            Export Audit CSV
          </Button>
        </div>
      </section>

      <div
        role="tablist"
        aria-label="Audit event category"
        className="inline-flex p-0.5 rounded-md bg-rail border border-subtle overflow-x-auto max-w-full"
      >
        {(
          [
            { id: "all", label: `All Events (${logs.length})` },
            { id: "access", label: `Access & Roles (${accessCount})` },
            { id: "scans", label: `Scans & Scope (${scansCount})` },
            { id: "reports", label: `Reports & Deletions (${reportsCount})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 sm:min-h-8 min-w-6 px-3 rounded text-xs whitespace-nowrap tabular-nums transition-colors duration-quick ${
              tab === t.id
                ? "bg-interactive text-ink-primary font-medium"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {err && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{err}</span>
          </span>
          <Button variant="outline" size="sm" onClick={loadLogs}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Shield}
          title="No audit events recorded yet"
          description="Domain verifications, scope updates, and PDF exports appear in this append-only ledger."
        />
      ) : (
        <div className="rounded-outer panel-machined border border-subtle overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="bg-rail border-b border-subtle text-xs font-medium text-ink-muted">
                <th className="py-2.5 px-4">Timestamp (UTC)</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Resource</th>
                <th className="py-2.5 px-4 text-right">Event ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {visible.map((l) => (
                <tr key={l.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-2.5 px-4 text-xs text-ink-secondary tabular-nums">
                    {formatDateUtc(l.created_at)}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-medium text-accent">{l.action}</td>
                  <td className="py-2.5 px-4 text-xs text-ink-primary">
                    <span>{l.resource_type}</span>
                    {l.resource_id && (
                      <>
                        <span className="text-ink-muted mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono text-ink-secondary">{l.resource_id.slice(0, 8)}</span>
                      </>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-ink-muted text-right">
                    {l.id.slice(0, 8)}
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
