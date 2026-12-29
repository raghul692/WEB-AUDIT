"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, FileCheck2, Globe, History, ScrollText } from "lucide-react";
import { formatDateShort, formatDnsMethod, formatScanStatus } from "@/lib/api-utils";
import type { AuditLogItem, ReportItem, ScanRunItem, TargetItem } from "../types";

export interface WorkspacePulseRailProps {
  readonly scans: readonly ScanRunItem[];
  readonly targets: readonly TargetItem[];
  readonly reports: readonly ReportItem[];
  readonly auditLogs: readonly AuditLogItem[];
}

function formatAuditAction(log: AuditLogItem): string {
  return log.action.replace(/[._]/g, " ");
}

function getScanToneClass(state: string): string {
  if (state === "completed") return "text-status-verified-fg";
  if (state === "failed" || state === "cancelled" || state === "rejected") {
    return "text-status-critical-fg";
  }
  if (state === "scanning" || state === "queued" || state === "discovering") {
    return "text-accent";
  }
  return "text-ink-secondary";
}

export function WorkspacePulseRail({
  scans,
  targets,
  reports,
  auditLogs,
}: WorkspacePulseRailProps) {
  const targetById = new Map(targets.map((t) => [t.id, t.domain]));

  return (
    <aside aria-label="Workspace operations and recent activity" className="space-y-5">
      {/* 1. Recent Scan Runs */}
      <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-subtle">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-ink-primary">Recent scans</h2>
          </div>
          <Link href="/dashboard/scans" className="text-xs font-medium text-accent hover:underline">
            All scans
          </Link>
        </div>

        {scans.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">No scan runs dispatched in this window.</p>
        ) : (
          <ul role="list" className="divide-y divide-subtle">
            {scans.slice(0, 5).map((scan) => {
              const domain = targetById.get(scan.target_id) || scan.id.slice(0, 8);
              return (
                <li key={scan.id}>
                  <Link
                    href={`/dashboard/scan/${scan.id}`}
                    className="py-2.5 px-1.5 -mx-1.5 flex items-start justify-between gap-3 hover:bg-elevated rounded-tag transition-colors duration-quick"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-medium text-ink-primary truncate">
                        {domain}
                      </div>
                      <div className={`text-xs mt-0.5 tabular-nums ${getScanToneClass(scan.state)}`}>
                        {formatScanStatus(scan.state)}
                        {typeof scan.risk_score === "number"
                          ? ` · ${scan.risk_score.toFixed(0)}/100`
                          : ""}
                        {typeof scan.coverage_pct === "number"
                          ? ` · ${scan.coverage_pct.toFixed(0)}% cov`
                          : ""}
                      </div>
                    </div>
                    <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                      {formatDateShort(scan.created_at)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 2. Target Domains */}
      <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-subtle">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-ink-primary">Target domains</h2>
          </div>
          <Link href="/dashboard/targets" className="text-xs font-medium text-accent hover:underline">
            Manage
          </Link>
        </div>

        {targets.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">No targets registered yet.</p>
        ) : (
          <ul role="list" className="divide-y divide-subtle">
            {targets.slice(0, 5).map((target) => (
              <li key={target.id}>
                <Link
                  href={`/dashboard/projects/${target.project_id}/targets`}
                  className="py-2.5 px-1.5 -mx-1.5 flex items-start justify-between gap-3 hover:bg-elevated rounded-tag transition-colors duration-quick"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-medium text-ink-primary truncate">
                      {target.domain}
                    </div>
                    <div className="text-xs text-ink-secondary mt-0.5">
                      {target.verified
                        ? formatDnsMethod(target.verification_method)
                        : "Public mode only"}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-tag border text-[11px] font-medium shrink-0 ${
                      target.verified
                        ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                        : "bg-status-medium-bg border-status-medium-border text-status-medium-fg"
                    }`}
                  >
                    {target.verified ? "Verified" : "Pending"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 3. Frozen SHA-256 Reports */}
      <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-subtle">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-ink-primary">Frozen reports</h2>
          </div>
          <Link href="/dashboard/reports" className="text-xs font-medium text-accent hover:underline">
            All reports
          </Link>
        </div>

        {reports.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">
            Generate a frozen PDF artifact from any completed scan.
          </p>
        ) : (
          <ul role="list" className="divide-y divide-subtle">
            {reports.slice(0, 4).map((rep) => (
              <li key={rep.id}>
                <Link
                  href={`/dashboard/scan/${rep.scan_run_id}/report`}
                  className="py-2.5 px-1.5 -mx-1.5 flex items-center justify-between gap-2 hover:bg-elevated rounded-tag transition-colors duration-quick"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-ink-primary truncate">
                      {rep.format.toUpperCase()} Report v{rep.version}
                    </div>
                    <div className="font-mono text-[11px] text-ink-muted truncate">
                      {rep.sha256 ? `sha256:${rep.sha256.slice(0, 12)}` : rep.status}
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.65} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Recent Workspace Audit Trail */}
      <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-subtle">
          <div className="flex items-center gap-2">
            <ScrollText className="w-4 h-4 text-ink-muted" strokeWidth={1.65} aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-ink-primary">Audit trail</h2>
          </div>
          <Link href="/dashboard/audit-logs" className="text-xs font-medium text-accent hover:underline">
            Full log
          </Link>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">No recent workspace events recorded.</p>
        ) : (
          <ul role="list" className="space-y-2.5">
            {auditLogs.slice(0, 4).map((log) => (
              <li key={log.id} className="flex items-start justify-between gap-3 text-xs">
                <span className="text-ink-secondary capitalize truncate">
                  {formatAuditAction(log)}
                </span>
                <time
                  dateTime={log.created_at}
                  className="text-[11px] text-ink-muted tabular-nums shrink-0"
                >
                  {formatDateShort(log.created_at)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
