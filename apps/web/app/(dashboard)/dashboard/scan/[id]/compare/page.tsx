"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeftRight, GitCompare } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { CompareRunSummary, computeScanDelta, swapScanPair } from "@/lib/compare-utils";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { CodeWell } from "@/components/ui/code-well";
import { SeverityBadge } from "@/components/severity-badge";

interface RawScanOption {
  id: string;
  mode?: string | null;
  profile?: string | null;
  scope_hash?: string | null;
  formula_version?: string | null;
  engine_versions?: Record<string, string> | null;
  created_at: string;
  risk_score: number | null;
  coverage_pct: number | null;
}

interface ScanOption extends CompareRunSummary {
  id: string;
  mode?: string;
  profile?: string | null;
  scope_hash?: string | null;
  formula_version?: string | null;
  engine_versions?: Record<string, string> | null;
  created_at: string;
  risk_score: number | null;
  coverage_pct: number | null;
}

interface DiffFindingRow {
  id: string;
  rule_id: string;
  title: string;
  severity: string;
  change: "new" | "resolved" | "persistent" | "reopened";
}

function formatScanOptionLabel(s: ScanOption): string {
  const modeLabel = (s.mode || "public").replace(/_/g, " ");
  const scoreLabel = typeof s.risk_score === "number" ? s.risk_score.toFixed(1) : "N/A";
  return `${s.id.slice(0, 8)} · ${modeLabel} · Posture ${scoreLabel}`;
}

function extractDiffRows(payload: Record<string, unknown>): DiffFindingRow[] {
  const rows: DiffFindingRow[] = [];
  const buckets: Array<{ key: string; change: DiffFindingRow["change"] }> = [
    { key: "new_findings", change: "new" },
    { key: "reopened_findings", change: "reopened" },
    { key: "resolved_findings", change: "resolved" },
    { key: "persistent_findings", change: "persistent" },
  ];
  for (const bucket of buckets) {
    const rawList = payload[bucket.key];
    if (!Array.isArray(rawList)) continue;
    for (const item of rawList) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      rows.push({
        id: String(rec.id || `${bucket.change}-${rows.length}`),
        rule_id: String(rec.rule_id || "—"),
        title: String(rec.title || rec.rule_id || "Finding"),
        severity: String(rec.severity || "informational"),
        change: bucket.change,
      });
    }
  }
  return rows;
}

const CHANGE_BADGE: Readonly<Record<DiffFindingRow["change"], string>> = {
  new: "text-status-critical-fg bg-status-critical-bg border-status-critical-border",
  reopened: "text-status-high-fg bg-status-high-bg border-status-high-border",
  resolved: "text-status-verified-fg bg-status-verified-bg border-status-verified-border",
  persistent: "text-ink-secondary bg-elevated border-subtle",
};

export default function ScanComparisonPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [allScans, setAllScans] = useState<ScanOption[]>([]);
  const [baselineId, setBaselineId] = useState("");
  const [targetId, setTargetId] = useState(scanId);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [err, setErr] = useState("");

  const loadScans = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await apiJson<unknown>("/api/v1/scans?limit=25");
      const list: ScanOption[] = normalizeList<RawScanOption>(res).map((s) => ({
        ...s,
        mode: s.mode ?? undefined,
      }));
      setAllScans(list);
      const others = list.filter((s) => s.id !== scanId);
      if (others.length > 0) setBaselineId((prev) => prev || others[0].id);
      setSyncedAt(new Date().toISOString());
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load scan runs for comparison");
    } finally {
      setRefreshing(false);
    }
  }, [scanId]);

  useEffect(() => {
    void loadScans();
  }, [loadScans]);

  const runA = allScans.find((s) => s.id === baselineId);
  const runB = allScans.find((s) => s.id === targetId);
  const deltaInfo = computeScanDelta(runA, runB);

  async function executeCompare(aId: string, bId: string) {
    if (!aId || !bId) return;
    setBusy(true);
    setErr("");
    try {
      const data = await apiJson<Record<string, unknown>>(
        `/api/v1/scans/${bId}/compare?prior_scan_id=${aId}`,
        { method: "POST" }
      );
      setResult(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Comparison failed");
    } finally {
      setBusy(false);
    }
  }

  function handleSwap() {
    if (!baselineId || !targetId) return;
    const [nextA, nextB] = swapScanPair(baselineId, targetId);
    setBaselineId(nextA);
    setTargetId(nextB);
    if (result) {
      void executeCompare(nextA, nextB);
    }
  }

  const diffRows = result ? extractDiffRows(result) : [];
  const subnav = buildScanSubnav(scanId);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref={`/dashboard/scan/${scanId}`}
          backLabel={`Scan ${scanId.slice(0, 8)}`}
          title="Compare scan runs"
          subtitle="Track regressions, resolved findings, persistent issues, and Security Posture Index deltas across compatible runs."
          syncedAt={syncedAt ?? undefined}
          refreshing={refreshing}
          onRefresh={loadScans}
        />
        <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadScans}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      {err && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg"
        >
          {err}
        </div>
      )}

      {baselineId && !deltaInfo.compatible && deltaInfo.warnings.length > 0 && (
        <div
          role="status"
          className="rounded-md bg-sheet border border-subtle border-l-2 border-l-status-medium-fg px-4 py-3 text-sm text-status-medium-fg space-y-1"
        >
          <div className="font-semibold">Not directly comparable — delta suppressed</div>
          <ul className="list-disc pl-5 text-xs text-ink-secondary space-y-0.5">
            {deltaInfo.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-outer panel-machined border border-subtle p-5 grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto] items-end gap-3">
        <div className="space-y-1.5">
          <label htmlFor="baseline-scan" className="block text-xs font-medium text-ink-secondary">
            Run A (Baseline)
          </label>
          <select
            id="baseline-scan"
            value={baselineId}
            onChange={(e) => setBaselineId(e.target.value)}
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-md bg-canvas border border-strong text-[16px] md:text-sm text-ink-primary tabular-nums focus:outline-none focus:border-focus"
          >
            {allScans.length === 0 ? (
              <option value="">No scan runs available</option>
            ) : (
              allScans.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatScanOptionLabel(s)}
                </option>
              ))
            )}
          </select>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={handleSwap}
          disabled={!baselineId || !targetId || baselineId === targetId}
          title="Swap Run A and Run B"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Swap A ↔ B</span>
        </Button>

        <div className="space-y-1.5">
          <label htmlFor="target-scan" className="block text-xs font-medium text-ink-secondary">
            Run B (Target)
          </label>
          <select
            id="target-scan"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-md bg-canvas border border-strong text-[16px] md:text-sm text-ink-primary tabular-nums focus:outline-none focus:border-focus"
          >
            {allScans.length === 0 ? (
              <option value={scanId}>{scanId.slice(0, 8)}</option>
            ) : (
              allScans.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatScanOptionLabel(s)}
                </option>
              ))
            )}
          </select>
        </div>

        <Button
          onClick={() => executeCompare(baselineId, targetId)}
          loading={busy}
          disabled={!baselineId || !targetId}
        >
          <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
          Compare runs
        </Button>
      </div>

      {result && (
        <div className="space-y-4">
          <div className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <div className="section-label">Posture delta (A → B)</div>
              <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
                {deltaInfo.compatible && deltaInfo.scoreDelta !== null
                  ? `${deltaInfo.scoreDelta >= 0 ? "+" : ""}${deltaInfo.scoreDelta.toFixed(1)}`
                  : "N/A"}
              </div>
            </div>
            <div>
              <div className="section-label">New regressions</div>
              <div className="text-xl font-semibold text-status-critical-fg mt-1 tabular-nums">
                {String(result.new_findings_count ?? 0)}
              </div>
            </div>
            <div>
              <div className="section-label">Reopened</div>
              <div className="text-xl font-semibold text-status-high-fg mt-1 tabular-nums">
                {String(result.reopened_findings_count ?? 0)}
              </div>
            </div>
            <div>
              <div className="section-label">Resolved findings</div>
              <div className="text-xl font-semibold text-status-verified-fg mt-1 tabular-nums">
                {String(result.resolved_findings_count ?? 0)}
              </div>
            </div>
            <div>
              <div className="section-label">Persistent issues</div>
              <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
                {String(result.persistent_findings_count ?? 0)}
              </div>
            </div>
          </div>

          <section className="rounded-inner bg-sheet border border-subtle overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink-primary">Structured finding diff</h2>
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="text-xs text-accent hover:underline"
              >
                {showRawJson ? "Hide raw diff JSON" : "Show raw diff JSON"}
              </button>
            </div>
            {diffRows.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-elevated border-b border-subtle text-ink-muted">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Change</th>
                      <th className="py-2.5 px-4 font-medium">Rule ID</th>
                      <th className="py-2.5 px-4 font-medium">Finding</th>
                      <th className="py-2.5 px-4 font-medium">Severity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {diffRows.map((row) => (
                      <tr key={`${row.change}-${row.id}`}>
                        <td className="py-2.5 px-4">
                          <span className={`px-2 py-0.5 rounded-tag border text-[11px] font-medium capitalize ${CHANGE_BADGE[row.change]}`}>
                            {row.change}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-ink-secondary">{row.rule_id}</td>
                        <td className="py-2.5 px-4 text-ink-primary font-medium">{row.title}</td>
                        <td className="py-2.5 px-4"><SeverityBadge severity={row.severity} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-4 py-6 text-xs text-ink-muted">
                Summary counts returned without row-level diff arrays. Toggle raw diff JSON above to inspect the full API response payload.
              </div>
            )}
          </section>

          {showRawJson && (
            <CodeWell
              label="Historical Diff Payload"
              lines={JSON.stringify(result, null, 2)
                .split("\n")
                .map((text) => ({ text }))}
            />
          )}
        </div>
      )}
    </div>
  );
}
