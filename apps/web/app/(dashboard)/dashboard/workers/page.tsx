"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Cpu, RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, formatScanStatus, normalizeList } from "@/lib/api-utils";
import {
  ABUSE_REPORTS_PREVIEW,
  CIRCUIT_BREAKERS_PREVIEW,
  DLQ_JOBS_PREVIEW,
  RULE_PACKS_PREVIEW,
  WORKER_POOLS_PREVIEW,
  type CircuitBreakerPreview,
} from "@/data/ops-preview";
import { PreviewBanner } from "@/components/preview-banner";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface ScanRun {
  id: string;
  mode: string;
  state: string;
  created_at: string;
}

type OpsTab = "fleet" | "breakers" | "dlq" | "abuse" | "rules";

const OPS_TABS = [
  { value: "fleet" as const, label: "Worker Fleet" },
  { value: "breakers" as const, label: "Circuit Breakers" },
  { value: "dlq" as const, label: "DLQ & Recovery" },
  { value: "abuse" as const, label: "Abuse & Blocklist" },
  { value: "rules" as const, label: "Rule Packs & Formula" },
];

const ACTIVE_STATES = new Set([
  "queued",
  "validating",
  "discovering",
  "scanning",
  "normalizing",
  "reporting",
]);

export default function WorkerFleetOpsPage() {
  const [tab, setTab] = useState<OpsTab>("fleet");
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [breakers, setBreakers] = useState<readonly CircuitBreakerPreview[]>(CIRCUIT_BREAKERS_PREVIEW);
  const [dlqRecovered, setDlqRecovered] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadScans = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiJson<unknown>("/api/v1/scans?limit=10");
      setScans(normalizeList<ScanRun>(res));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load recent worker dispatches.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadScans();
  }, [loadScans]);

  function toggleBreaker(id: string) {
    setBreakers((prev) =>
      prev.map((cb) => {
        if (cb.id !== id) return cb;
        const nextState = cb.state === "open" ? "closed" : "open";
        return { ...cb, state: nextState };
      })
    );
  }

  const activeRuns = scans.filter((s) => ACTIVE_STATES.has(s.state));

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="section-label">Platform Ops · Gated Console</span>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight mt-0.5">
            Worker fleet, circuit breakers &amp; rule registry
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Isolated tenant-safe dispatch queue alongside preview operator controls for fleet health, DLQ recovery, and version governance.
          </p>
        </div>
        <Link
          href="/trust/security"
          className="min-h-11 sm:min-h-8 inline-flex items-center text-sm text-accent hover:underline"
        >
          Security Architecture →
        </Link>
      </section>

      <PreviewBanner message="Preview mode · cluster pool health, circuit breakers, DLQ jobs, abuse reports, and rule registry stay in this session until Platform Ops APIs are connected. Tenant recent dispatches below are live." />

      <Tabs
        ariaLabel="Platform operations console sections"
        idPrefix="ops-console"
        options={OPS_TABS}
        value={tab}
        onChange={setTab}
        variant="underline"
      />

      {tab === "fleet" && (
        <div className="space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </span>
              <Button variant="outline" size="sm" onClick={loadScans}>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          <section className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="lg:pr-5 lg:border-r border-subtle">
              <div className="section-label">Active tenant jobs</div>
              <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">{activeRuns.length}</div>
              <div className="text-xs text-ink-secondary">Live workspace API</div>
            </div>
            <div className="lg:pr-5 lg:border-r border-subtle">
              <div className="section-label">Egress isolation</div>
              <div className="text-xl font-semibold text-status-verified-fg mt-1">Isolated egress</div>
              <div className="text-xs text-ink-secondary">IMDS &amp; private ranges denied</div>
            </div>
            <div className="lg:pr-5 lg:border-r border-subtle">
              <div className="section-label">Container lifecycle</div>
              <div className="text-xl font-semibold text-ink-primary mt-1">Ephemeral</div>
              <div className="text-xs text-ink-secondary">Torn down after each run</div>
            </div>
            <div>
              <div className="section-label">Response ceiling</div>
              <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">5 MiB</div>
              <div className="text-xs text-ink-secondary tabular-nums">15m max wall-clock</div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-lg border border-subtle bg-sheet overflow-hidden">
              <div className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-accent" aria-hidden="true" />
                  <h2 className="text-base font-medium text-ink-primary">Sample Worker Pools</h2>
                </div>
                <span className="text-[11px] text-accent font-medium">Preview · sample fleet</span>
              </div>
              <div className="divide-y divide-subtle text-sm">
                {WORKER_POOLS_PREVIEW.map((p) => (
                  <div key={p.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-ink-primary font-semibold">{p.name}</div>
                      <div className="text-xs text-ink-secondary mt-0.5">{p.role}</div>
                      <div className="text-[11px] font-mono text-ink-muted mt-0.5">{p.imageDigest}</div>
                    </div>
                    <div className="text-right text-xs shrink-0 space-y-0.5">
                      <div className="font-medium text-ink-secondary">
                        {p.status === "preview_nominal"
                          ? "Preview · Nominal"
                          : p.status === "preview_degraded"
                          ? "Preview · Elevated queue"
                          : "Preview · Paused"}
                      </div>
                      <div className="text-ink-muted tabular-nums">
                        {p.concurrency} · Queue {p.queueDepth}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-subtle bg-sheet overflow-hidden">
              <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
                <h2 className="text-base font-medium text-ink-primary">Recent Tenant Dispatches (Live)</h2>
                <Link href="/dashboard/scans" className="min-h-11 sm:min-h-8 inline-flex items-center text-xs font-medium text-accent hover:underline">
                  All runs
                </Link>
              </div>
              {loading ? (
                <div className="p-4"><TableRowsSkeleton rows={3} /></div>
              ) : (
                <div className="divide-y divide-subtle text-sm">
                  {scans.slice(0, 6).map((s) => (
                    <Link
                      key={s.id}
                      href={`/dashboard/scan/${s.id}`}
                      className="px-4 py-3 min-h-11 flex items-center justify-between gap-3 hover:bg-elevated transition-colors duration-quick"
                    >
                      <div className="min-w-0">
                        <div className="text-ink-primary flex items-center gap-2">
                          <span className="font-mono text-xs">{s.id.slice(0, 8)}</span>
                          <span className="text-ink-muted" aria-hidden="true">·</span>
                          <span>{s.mode}</span>
                        </div>
                        <div className="text-xs text-ink-muted tabular-nums mt-0.5">{formatDateUtc(s.created_at)}</div>
                      </div>
                      <span className="text-xs font-medium text-ink-secondary shrink-0">
                        {formatScanStatus(s.state)}
                      </span>
                    </Link>
                  ))}
                  {scans.length === 0 && !error && (
                    <div className="p-6 text-center text-sm text-ink-muted">No recent worker dispatches.</div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === "breakers" && (
        <div className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle">
          {breakers.map((cb) => (
            <div key={cb.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded-tag bg-elevated border border-subtle uppercase text-ink-muted">{cb.scope}</span>
                  <span className="font-semibold text-sm text-ink-primary">{cb.target}</span>
                </div>
                <p className="text-ink-secondary">{cb.reason} · {cb.updatedAtUtc}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <span className={cb.state === "open" ? "text-status-critical-fg font-semibold" : cb.state === "half_open" ? "text-status-medium-fg font-semibold" : "text-status-verified-fg font-semibold"}>
                  {cb.state.toUpperCase()}
                </span>
                <Button size="sm" variant="outline" onClick={() => toggleBreaker(cb.id)}>
                  {cb.state === "open" ? "Resume (Preview)" : "Trip kill switch (Preview)"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "dlq" && (
        <div className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle">
          {DLQ_JOBS_PREVIEW.map((job) => {
            const recovered = dlqRecovered.has(job.id);
            return (
              <div key={job.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="font-mono text-sm text-ink-primary font-semibold">
                    {job.id} · {job.jobType}
                  </div>
                  <p className="text-ink-secondary">
                    Workspace: {job.workspace} · Attempts: {job.attempts} · {job.failureReason}
                  </p>
                  <p className="text-ink-muted">Stale since {job.staleSinceUtc}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={recovered}
                  onClick={() => setDlqRecovered((prev) => new Set([...prev, job.id]))}
                >
                  {recovered ? "Requeued (Preview)" : "Requeue safely (Preview)"}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {tab === "abuse" && (
        <div className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle">
          {ABUSE_REPORTS_PREVIEW.map((rep) => (
            <div key={rep.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm text-ink-primary font-semibold">{rep.targetDomain}</span>
                  <span className="px-1.5 py-0.5 rounded-tag bg-elevated border border-subtle uppercase text-ink-muted">{rep.status}</span>
                </div>
                <p className="text-ink-secondary">{rep.summary}</p>
                <p className="text-ink-muted">Reported by {rep.reporter} · {rep.reportedAtUtc}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "rules" && (
        <div className="rounded-inner border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2.5 px-4 font-medium">Component</th>
                <th className="py-2.5 px-4 font-medium">Version</th>
                <th className="py-2.5 px-4 font-medium">Pinned Digest</th>
                <th className="py-2.5 px-4 font-medium">Golden Fixtures</th>
                <th className="py-2.5 px-4 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {RULE_PACKS_PREVIEW.map((rp) => (
                <tr key={rp.id}>
                  <td className="py-2.5 px-4 font-medium text-ink-primary">{rp.component}</td>
                  <td className="py-2.5 px-4 font-mono text-accent">{rp.version}</td>
                  <td className="py-2.5 px-4 font-mono text-ink-muted">{rp.digest}</td>
                  <td className="py-2.5 px-4">
                    <span className={rp.goldenFixtureStatus === "passed" ? "text-status-verified-fg" : "text-status-medium-fg"}>
                      {rp.goldenFixtureStatus === "passed" ? "Passed" : "Review needed"}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-ink-muted tabular-nums">{rp.updatedAtUtc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
