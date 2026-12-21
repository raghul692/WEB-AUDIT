"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { escapeCsvCell, formatEngineName, normalizeList } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { SeverityBadge } from "@/components/severity-badge";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface FindingItem {
  id: string;
  rule_id: string;
  engine: string;
  severity: string;
  affected_asset: string;
  location_pointer?: string;
}

interface AssetSummaryRow {
  asset: string;
  count: number;
  engines: string[];
  highest: string;
}

const SEVERITY_RANK: Readonly<Record<string, number>> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  informational: 1,
};

function groupAssets(findings: FindingItem[]): AssetSummaryRow[] {
  const map = new Map<string, { asset: string; count: number; engines: Set<string>; highest: string }>();
  for (const f of findings) {
    const key = f.affected_asset || "/";
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { asset: key, count: 1, engines: new Set([f.engine]), highest: f.severity });
      continue;
    }
    existing.count += 1;
    existing.engines.add(f.engine);
    if ((SEVERITY_RANK[f.severity.toLowerCase()] || 0) > (SEVERITY_RANK[existing.highest.toLowerCase()] || 0)) {
      existing.highest = f.severity;
    }
  }
  return Array.from(map.values()).map((entry) => ({
    ...entry,
    engines: Array.from(entry.engines),
  }));
}

export default function ScanDiscoveredAssetsPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [selectedAsset, setSelectedAsset] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiJson<unknown>(`/api/v1/findings?scan_id=${scanId}&limit=100`);
      const list = normalizeList<FindingItem>(res);
      setFindings(list);
      if (list.length > 0) setSelectedAsset(list[0].affected_asset || "/");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load discovered assets");
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  const assetRows = groupAssets(findings);
  const activeRow = assetRows.find((a) => a.asset === selectedAsset) || assetRows[0];

  function exportCsv() {
    const csv = [
      ["asset", "findings_count", "engines"].map(escapeCsvCell).join(","),
      ...assetRows.map((r) =>
        [r.asset, r.count, r.engines.map(formatEngineName).join("; ")].map(escapeCsvCell).join(",")
      ),
    ].join("\n");
    downloadTextSafe(csv, `scan-${scanId.slice(0, 8)}-assets.csv`, "text/csv;charset=utf-8;");
  }

  const subnav = buildScanSubnav(scanId, { assets: assetRows.length });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href={`/dashboard/scan/${scanId}`}
              className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary transition-colors duration-quick"
            >
              ← Scan <span className="font-mono ml-1">{scanId.slice(0, 8)}</span>
            </Link>
            <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
              Discovered assets
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Routes and surfaces observed in findings for this bounded scan run.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={assetRows.length === 0}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
        <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadAssets}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : assetRows.length === 0 ? (
        <div className="rounded-lg bg-sheet border border-subtle p-8 text-center text-sm text-ink-muted">
          No affected asset routes recorded for this scan yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-lg border border-subtle bg-sheet overflow-x-auto">
            <table role="grid" className="w-full min-w-[440px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Asset / Route</th>
                  <th className="py-2.5 px-4 font-medium">Disposition</th>
                  <th className="py-2.5 px-4 font-medium text-right">Findings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {assetRows.map((row) => {
                  const isSelected = activeRow?.asset === row.asset;
                  return (
                    <tr
                      key={row.asset}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-interactive/50"
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-ink-primary max-w-xs">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedAsset(row.asset)}
                          className="min-h-[24px] w-full text-left inline-flex items-center truncate text-ink-primary hover:text-accent transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
                        >
                          <span className="truncate">{row.asset}</span>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-status-verified-fg">
                        In-scope
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs text-ink-secondary tabular-nums">
                        {row.count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {activeRow && (
            <aside className="lg:col-span-5 rounded-lg bg-elevated border border-subtle p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-mono text-sm font-medium text-ink-primary break-all">
                  {activeRow.asset}
                </h2>
                <SeverityBadge severity={activeRow.highest} />
              </div>
              <div className="divide-y divide-subtle text-sm">
                <div className="py-2 flex justify-between gap-3">
                  <span className="text-ink-muted">Disposition</span>
                  <span className="text-status-verified-fg font-medium">Crawled (in-scope)</span>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <span className="text-ink-muted shrink-0">Engines triggered</span>
                  <span className="text-ink-primary text-right">
                    {activeRow.engines.map(formatEngineName).join(", ")}
                  </span>
                </div>
              </div>
              <Link
                href={`/dashboard/findings?scan_id=${scanId}`}
                className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-accent hover:underline"
              >
                Inspect route findings →
              </Link>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
