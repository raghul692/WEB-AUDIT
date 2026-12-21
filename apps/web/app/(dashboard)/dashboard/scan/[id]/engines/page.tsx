"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiJson } from "@/lib/api-client";
import { formatCheckState, formatEngineName, normalizeList } from "@/lib/api-utils";
import { AUDIT_ENGINES, type EngineId } from "@/lib/engines";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { CodeWell } from "@/components/ui/code-well";
import { Tabs } from "@/components/ui/tabs";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EngineSpecializedViewer } from "@/components/engine-specialized-viewers";

interface EngineJob {
  id: string;
  engine: string;
  engine_version: string;
  state: string;
  error?: string;
}

type EngineFilter = "all" | "completed" | "failed" | "skipped";

const SKIPPED_STATES = new Set(["skipped", "not_tested", "not_applicable"]);

function engineOutcomeClass(state: string): string {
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
  const [filter, setFilter] = useState<EngineFilter>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [activeCatalogId, setActiveCatalogId] = useState<EngineId>("security_config");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const loadEngines = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiJson<unknown>(`/api/v1/scans/${scanId}/engines`);
      const list = normalizeList<EngineJob>(payload);
      setEngines(list);
      if (list.length > 0) setSelectedId(list[0].id);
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
  const completedCount = engines.filter((e) => e.state === "completed" || e.state === "passed").length;
  const failedCount = engines.filter((e) => e.state === "failed").length;
  const skippedCount = engines.filter((e) => SKIPPED_STATES.has(e.state)).length;

  const subnav = buildScanSubnav(scanId, { engines: engines.length });

  const filterTabs = [
    { value: "all" as const, label: "All", badge: engines.length },
    { value: "completed" as const, label: "Completed", badge: completedCount },
    { value: "failed" as const, label: "Failed", badge: failedCount },
    { value: "skipped" as const, label: "Skipped / Not tested", badge: skippedCount },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <Link
            href={`/dashboard/scan/${scanId}`}
            className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary transition-colors duration-quick"
          >
            ← Scan <span className="font-mono ml-1">{scanId.slice(0, 8)}</span>
          </Link>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
            15 Audit Engines &amp; Execution Matrix
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5 tabular-nums">
            {completedCount} of {engines.length} dispatched engine jobs completed. Select any engine below to inspect its specialized findings and caveats.
          </p>
        </div>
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

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-lg border border-subtle bg-sheet overflow-x-auto">
            <table role="grid" className="w-full min-w-[440px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Engine</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium text-right">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {visible.map((eng) => {
                  const isSelected = selected?.id === eng.id;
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
                          className="min-h-[24px] w-full text-left inline-flex items-center text-ink-primary hover:text-accent transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
                        >
                          {formatEngineName(eng.engine)}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary tabular-nums font-mono">
                        v{eng.engine_version}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs font-medium">
                        <span className={engineOutcomeClass(eng.state)}>
                          {formatCheckState(eng.state)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-6 px-4 text-center text-ink-muted text-sm">
                      No engine jobs match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {selected && (
            <aside className="lg:col-span-5 rounded-lg bg-elevated border border-subtle p-5 space-y-4">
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
                  <span className="text-ink-primary font-medium">
                    {formatCheckState(selected.state)}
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
              <Link
                href={`/dashboard/scan/${scanId}/findings`}
                className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-accent hover:underline"
              >
                View related findings →
              </Link>
            </aside>
          )}
        </div>
      )}

      <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-4">
        <div>
          <div className="section-label">Master Spec Section II.P</div>
          <h2 className="text-base font-semibold text-ink-primary mt-0.5">
            Specialized 15-Engine Viewers
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {AUDIT_ENGINES.map((engine) => {
            const active = activeCatalogId === engine.id;
            return (
              <button
                key={engine.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveCatalogId(engine.id)}
                className={`text-left px-3 py-2.5 min-h-[44px] rounded-control border text-xs transition-colors duration-quick ${
                  active
                    ? "bg-accent-soft border-accent-border text-ink-primary font-semibold"
                    : "bg-elevated border-subtle text-ink-secondary hover:text-ink-primary hover:border-strong"
                }`}
              >
                <div className="font-mono text-[11px] text-accent">
                  #{String(engine.number).padStart(2, "0")}
                </div>
                <div className="truncate mt-0.5">{engine.shortName}</div>
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-subtle">
          <EngineSpecializedViewer engineId={activeCatalogId} />
        </div>
      </section>
    </div>
  );
}
