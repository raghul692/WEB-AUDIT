"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiJson } from "@/lib/api-client";
import {
  formatEngineName,
  formatEngineOutcome,
  normalizeList,
} from "@/lib/api-utils";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { CodeWell } from "@/components/ui/code-well";
import { Tabs } from "@/components/ui/tabs";
import { PageHeader } from "@/components/ui/page-header";
import { DirectorySkeleton } from "@/components/ui/skeleton";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";

interface EngineJob {
  id: string;
  engine: string;
  engine_version: string;
  state: string;
  error?: string;
}

interface ScanFinding {
  id: string;
  rule_id: string;
  engine: string;
  title: string;
  severity: string;
  verification: string;
  affected_asset: string;
}

type EngineFilter = "all" | "completed" | "failed" | "skipped";

const SKIPPED_STATES = new Set(["skipped", "not_tested", "not_applicable"]);

function engineOutcomeClass(state: string, findingsCount = 0): string {
  if (state === "completed" && findingsCount > 0) return "text-status-medium-fg";
  if (state === "completed" || state === "passed") return "text-status-verified-fg";
  if (state === "failed") return "text-status-critical-fg";
  if (state === "running" || state === "queued") return "text-accent";
  return "text-status-untested-fg";
}

function matchesEngineFilter(eng: EngineJob, filter: EngineFilter): boolean {
  if (filter === "all") return true;
  if (filter === "completed") return eng.state === "completed" || eng.state === "passed";
  if (filter === "failed") return eng.state === "failed";
  return SKIPPED_STATES.has(eng.state);
}

export default function ScanEnginesMatrixPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [engines, setEngines] = useState<EngineJob[]>([]);
  const [findings, setFindings] = useState<ScanFinding[]>([]);
  const [findingsTotal, setFindingsTotal] = useState(0);
  const [filter, setFilter] = useState<EngineFilter>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const loadEngines = useCallback(async () => {
    setLoading(true);
    try {
      const [engPayload, findPayload] = await Promise.all([
        apiJson<unknown>(`/api/v1/scans/${scanId}/engines`),
        apiJson<unknown>(`/api/v1/findings?scan_id=${scanId}&limit=100`),
      ]);
      const list = normalizeList<EngineJob>(engPayload);
      const findList = normalizeList<ScanFinding>(findPayload);
      const totalVal =
        typeof findPayload === "object" &&
        findPayload !== null &&
        typeof (findPayload as { total?: unknown }).total === "number"
          ? (findPayload as { total: number }).total
          : findList.length;
      setEngines(list);
      setFindings(findList);
      setFindingsTotal(totalVal);
      if (list.length > 0) setSelectedId((prev) => prev || list[0].id);
      setSyncedAt(new Date().toISOString());
      setHasLoadedOnce(true);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load engines");
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    void loadEngines();
  }, [loadEngines]);

  const visible = engines.filter((e) => matchesEngineFilter(e, filter));
  const selected = visible.find((e) => e.id === selectedId) || visible[0] || engines[0];
  const selectedFindings = selected
    ? findings.filter((f) => f.engine === selected.engine)
    : [];
  const completedCount = engines.filter((e) => e.state === "completed" || e.state === "passed").length;
  const failedCount = engines.filter((e) => e.state === "failed").length;
  const skippedCount = engines.filter((e) => SKIPPED_STATES.has(e.state)).length;

  const subnav = buildScanSubnav(scanId, { engines: engines.length, findings: findingsTotal });

  const filterTabs = [
    { value: "all" as const, label: "All", badge: engines.length },
    { value: "completed" as const, label: "Completed", badge: completedCount },
    { value: "failed" as const, label: "Failed", badge: failedCount },
    { value: "skipped" as const, label: "Skipped / Not tested", badge: skippedCount },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref={`/dashboard/scan/${scanId}`}
          backLabel={`Scan ${scanId.slice(0, 8)}`}
          title="Audit Engines & Execution Matrix"
          subtitle={`${completedCount} of ${engines.length} dispatched engine jobs completed. Select any engine below to inspect its execution status and real findings for this run.`}
          syncedAt={syncedAt ?? undefined}
          refreshing={loading && hasLoadedOnce}
          onRefresh={loadEngines}
        />
        <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
      </div>

      {err && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{err}</span>
          <button
            type="button"
            onClick={loadEngines}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      <Tabs
        ariaLabel="Engine outcome filter"
        idPrefix="eng-filter"
        options={filterTabs}
        value={filter}
        onChange={setFilter}
      />

      {loading && !hasLoadedOnce ? (
        <DirectorySkeleton />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-outer panel-machined border border-subtle overflow-x-auto">
            <table role="grid" className="w-full min-w-[440px] border-collapse text-left">
              <thead>
                <tr className="bg-rail border-b border-subtle text-xs text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Engine</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium text-right">Findings</th>
                  <th className="py-2.5 px-4 font-medium text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {visible.map((eng) => {
                  const isSelected = selected?.id === eng.id;
                  const count = findings.filter((f) => f.engine === eng.engine).length;
                  return (
                    <tr
                      key={eng.id}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-interactive/50"
                      }`}
                    >
                      <td className="py-2.5 px-4 font-medium text-ink-primary">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedId(eng.id)}
                          className="min-h-[36px] w-full text-left inline-flex items-center text-ink-primary hover:text-accent transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
                        >
                          {formatEngineName(eng.engine)}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary tabular-nums font-mono">
                        v{eng.engine_version}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs text-ink-secondary tabular-nums">
                        {count}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-medium">
                        <span className={engineOutcomeClass(eng.state, count)}>
                          {formatEngineOutcome(eng.state, count)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 px-4 text-center text-ink-muted text-sm">
                      No engine jobs match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {selected && (
            <aside className="lg:col-span-5 rounded-outer panel-machined border border-subtle p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink-primary">
                  {formatEngineName(selected.engine)}
                </h2>
                <span className="text-xs font-medium text-accent tabular-nums font-mono">
                  v{selected.engine_version}
                </span>
              </div>
              <div className="divide-y divide-subtle text-sm">
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-ink-muted">Job ID</span>
                  <span className="font-mono text-xs text-ink-secondary">{selected.id.slice(0, 12)}</span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-ink-muted">Outcome</span>
                  <span className={`font-medium ${engineOutcomeClass(selected.state, selectedFindings.length)}`}>
                    {formatEngineOutcome(selected.state, selectedFindings.length)}
                  </span>
                </div>
              </div>
              <CodeWell
                label="Sanitized Execution Log"
                lines={[
                  { text: `engine=${selected.engine} version=${selected.engine_version}` },
                  { text: `state=${selected.state}` },
                  ...(selected.error
                    ? [{ text: `error=${selected.error}`, variant: "err" as const }]
                    : [{ text: "egress_isolation=worker_net · secret_redaction=enabled", variant: "fix" as const }]),
                ]}
              />

              <div className="space-y-2 pt-2 border-t border-subtle">
                <div className="text-xs font-semibold text-ink-primary tabular-nums">
                  Findings from this engine ({selectedFindings.length})
                </div>
                {selectedFindings.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    {SKIPPED_STATES.has(selected.state) || selected.state === "failed"
                      ? "This engine did not complete execution for this run."
                      : "No findings reported by this engine for this scan."}
                  </p>
                ) : (
                  <div className="divide-y divide-subtle rounded-control border border-subtle bg-sheet">
                    {selectedFindings.map((f) => (
                      <Link
                        key={f.id}
                        href={`/dashboard/findings/${f.id}`}
                        className="p-2.5 min-h-[40px] flex flex-wrap items-center justify-between gap-2 hover:bg-interactive/60 transition-colors duration-quick"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-ink-primary truncate">{f.title}</div>
                          <div className="font-mono text-[11px] text-ink-muted truncate">{f.rule_id}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <SeverityBadge severity={f.severity} />
                          <VerificationBadge verification={f.verification} />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <Link
                href={`/dashboard/scan/${scanId}/findings`}
                className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-accent hover:underline"
              >
                View all scan findings →
              </Link>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
