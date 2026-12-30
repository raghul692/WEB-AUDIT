"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiJson } from "@/lib/api-client";
import { formatEngineName, normalizeList } from "@/lib/api-utils";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { WorkflowBadge } from "@/components/workflow-badge";
import { EvidenceSourceBadge, inferEvidenceSource } from "@/components/evidence-source-badge";
import { PageHeader } from "@/components/ui/page-header";
import { TableEmptyNotice } from "@/components/ui/data-table";
import { DirectorySkeleton } from "@/components/ui/skeleton";

interface FindingItem {
  id: string;
  rule_id: string;
  title: string;
  severity: string;
  verification?: string;
  status?: string;
  engine?: string;
  source?: string;
}

export default function ScanScopedFindingsPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [findingsTotal, setFindingsTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadFindings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<unknown>(`/api/v1/findings?scan_id=${scanId}&limit=100`);
      const list = normalizeList<FindingItem>(data);
      const totalVal =
        typeof data === "object" &&
        data !== null &&
        typeof (data as { total?: unknown }).total === "number"
          ? (data as { total: number }).total
          : list.length;
      setFindings(list);
      setFindingsTotal(totalVal);
      setSyncedAt(new Date().toISOString());
      setHasLoadedOnce(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load findings for this scan");
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    void loadFindings();
  }, [loadFindings]);

  const subnav = buildScanSubnav(scanId, { findings: findingsTotal });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref={`/dashboard/scan/${scanId}`}
          backLabel={`Scan ${scanId.slice(0, 8)}`}
          title="Scan findings"
          subtitle={`Findings scoped exclusively to run ${scanId.slice(0, 8)}, with evidence source separation.`}
          syncedAt={syncedAt ?? undefined}
          refreshing={loading && hasLoadedOnce}
          onRefresh={loadFindings}
          actions={
            <Link
              href={`/dashboard/findings?scan_id=${scanId}`}
              className="min-h-[36px] px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive inline-flex items-center"
            >
              Open full triage queue →
            </Link>
          }
        />
        <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={loadFindings} className="text-xs underline font-medium">Retry</button>
        </div>
      )}

      <div className="rounded-outer panel-machined border border-subtle overflow-x-auto">
        {loading && !hasLoadedOnce ? (
          <DirectorySkeleton />
        ) : findings.length === 0 ? (
          <TableEmptyNotice
            kind="no_findings_check_coverage"
            entityLabel="findings"
            coverageHref={`/dashboard/scan/${scanId}/coverage`}
          />
        ) : (
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead className="bg-rail border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2.5 px-4 font-medium">Finding</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-4 font-medium">Severity</th>
                <th className="py-2.5 px-4 font-medium">Verification</th>
                <th className="py-2.5 px-4 font-medium">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {findings.map((f) => (
                <tr key={f.id} className="hover:bg-interactive/40 transition-colors duration-quick">
                  <td className="py-3 px-4">
                    <Link
                      href={`/dashboard/findings/${f.id}`}
                      className="min-h-[36px] py-1 inline-flex items-center font-medium text-sm text-ink-primary hover:text-accent"
                    >
                      {f.title}
                    </Link>
                    <div className="text-ink-muted font-mono mt-0.5">
                      {f.rule_id} {f.engine ? `· ${formatEngineName(f.engine)}` : ""}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <EvidenceSourceBadge source={inferEvidenceSource(f)} compact />
                  </td>
                  <td className="py-3 px-4"><SeverityBadge severity={f.severity} /></td>
                  <td className="py-3 px-4"><VerificationBadge verification={f.verification || "not_tested"} /></td>
                  <td className="py-3 px-4"><WorkflowBadge status={f.status || "new"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
