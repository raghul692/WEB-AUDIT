"use client";

import React, { useState } from "react";
import Link from "next/link";
import { EVIDENCE_ACCESS_LOG_PREVIEW } from "@/data/governance-preview";
import { PreviewBanner } from "@/components/preview-banner";
import { escapeCsvCell } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

export default function EvidenceAccessLogPage() {
  const [actionFilter, setActionFilter] = useState("");

  const visible = EVIDENCE_ACCESS_LOG_PREVIEW.filter(
    (entry) => !actionFilter || entry.action === actionFilter
  );

  function exportLogCsv() {
    const rows = [
      ["timestamp_utc", "actor_email", "role", "action", "resource_id", "ip_masked"]
        .map(escapeCsvCell)
        .join(","),
      ...visible.map((r) =>
        [r.timestampUtc, r.actorEmail, r.role, r.action, r.resourceId, r.ipMasked]
          .map(escapeCsvCell)
          .join(",")
      ),
    ].join("\n");
    downloadTextSafe(rows, "evidence-access-log-preview.csv", "text/csv;charset=utf-8;");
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
            Dedicated chain-of-custody record tracking who viewed, copied, downloaded, or shared sanitized evidence artifacts.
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
            <option value="VIEW_EVIDENCE">View evidence</option>
            <option value="DOWNLOAD_PDF">Download PDF</option>
            <option value="COPY_REDACTED">Copy redacted</option>
            <option value="SHARE_LINK_CREATED">Share link created</option>
          </select>
          <Button size="sm" variant="outline" onClick={exportLogCsv}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </div>

      <PreviewBanner />

      <div className="rounded-inner bg-sheet border border-subtle overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs border-collapse">
          <thead className="bg-elevated border-b border-subtle text-ink-muted">
            <tr>
              <th className="py-2.5 px-4 font-medium">Timestamp (UTC)</th>
              <th className="py-2.5 px-4 font-medium">Actor</th>
              <th className="py-2.5 px-4 font-medium">Role</th>
              <th className="py-2.5 px-4 font-medium">Action</th>
              <th className="py-2.5 px-4 font-medium">Resource</th>
              <th className="py-2.5 px-4 font-medium">Masked IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-subtle tabular-nums">
            {visible.map((row) => (
              <tr key={row.id}>
                <td className="py-2.5 px-4 text-ink-muted whitespace-nowrap">{row.timestampUtc}</td>
                <td className="py-2.5 px-4 font-mono text-ink-primary">{row.actorEmail}</td>
                <td className="py-2.5 px-4 capitalize text-ink-secondary">{row.role}</td>
                <td className="py-2.5 px-4 font-mono text-accent">{row.action}</td>
                <td className="py-2.5 px-4 font-mono text-ink-secondary">{row.resourceId}</td>
                <td className="py-2.5 px-4 font-mono text-ink-muted">{row.ipMasked}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
