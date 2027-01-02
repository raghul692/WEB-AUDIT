"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Cpu, RefreshCw, ShieldAlert } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
import { formatDateUtc, formatScanStatus, normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";

interface WorkerPool {
  name: string;
  queue_depth: number;
  status: string;
}

interface WorkerFleetResponse {
  pools: WorkerPool[];
  active_scans: number;
}

interface CircuitBreakerRecord {
  id: string;
  scope_type: string;
  scope_key: string;
  state: "closed" | "open";
  reason?: string | null;
  updated_at: string;
}

interface DlqRecord {
  id: string;
  queue_name: string;
  task_name: string;
  error: string;
  attempts: number;
  replayed_at: string | null;
  created_at: string;
}

interface AbuseReportRecord {
  id: string;
  domain: string;
  reason: string;
  status: string;
}

interface RulePackRecord {
  id: string;
  engine: string;
  version: string;
  digest: string;
  is_active: boolean;
}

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
  { value: "rules" as const, label: "Rule Packs" },
];

export default function WorkerFleetOpsPage() {
  const { user, isProvided } = useAuthUser();
  const [tab, setTab] = useState<OpsTab>("fleet");
  const [isPlatformAdmin, setIsPlatformAdmin] = useState<boolean | null>(null);
  const [fleet, setFleet] = useState<WorkerFleetResponse | null>(null);
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [breakers, setBreakers] = useState<CircuitBreakerRecord[]>([]);
  const [dlq, setDlq] = useState<DlqRecord[]>([]);
  const [abuse, setAbuse] = useState<AbuseReportRecord[]>([]);
  const [rulePacks, setRulePacks] = useState<RulePackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const loadOps = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const admin =
        isProvided && user
          ? Boolean(user.is_platform_admin)
          : Boolean((await apiJson<{ is_platform_admin?: boolean }>("/api/v1/auth/me")).is_platform_admin);
      setIsPlatformAdmin(admin);

      const scanRes = await apiJson<unknown>("/api/v1/scans?limit=10");
      setScans(normalizeList<ScanRun>(scanRes));

      if (!admin) {
        setLoading(false);
        return;
      }

      const [fleetRes, cbRes, dlqRes, abuseRes, rulesRes] = await Promise.all([
        apiJson<WorkerFleetResponse>("/api/v1/ops/workers"),
        apiJson<unknown>("/api/v1/ops/circuit-breakers"),
        apiJson<unknown>("/api/v1/ops/dlq"),
        apiJson<unknown>("/api/v1/ops/abuse-reports"),
        apiJson<unknown>("/api/v1/ops/rule-packs"),
      ]);
      setFleet(fleetRes);
      setBreakers(normalizeList<CircuitBreakerRecord>(cbRes));
      setDlq(normalizeList<DlqRecord>(dlqRes));
      setAbuse(normalizeList<AbuseReportRecord>(abuseRes));
      setRulePacks(normalizeList<RulePackRecord>(rulesRes));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load platform operations telemetry.");
    } finally {
      setLoading(false);
    }
  }, [isProvided, user]);

  useEffect(() => {
    void loadOps();
  }, [loadOps]);

  async function toggleBreaker(cb: CircuitBreakerRecord) {
    setBusyId(cb.id);
    setError("");
    setMsg("");
    const nextState = cb.state === "open" ? "closed" : "open";
    try {
      await apiJson("/api/v1/ops/circuit-breakers", {
        method: "POST",
        body: JSON.stringify({
          scope_type: cb.scope_type,
          scope_key: cb.scope_key,
          state: nextState,
          reason: nextState === "open" ? "Manually tripped by platform ops" : "Manually closed by platform ops",
        }),
      });
      setMsg(`Circuit breaker ${cb.scope_type}:${cb.scope_key} set to ${nextState}.`);
      await loadOps();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update circuit breaker.");
    } finally {
      setBusyId(null);
    }
  }

  async function replayDlq(entry: DlqRecord) {
    setBusyId(entry.id);
    setError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/ops/dlq/${entry.id}/replay`, { method: "POST" });
      setMsg(`Marked DLQ entry ${entry.id.slice(0, 8)} as replayed.`);
      await loadOps();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to replay DLQ job.");
    } finally {
      setBusyId(null);
    }
  }

  if (!loading && isPlatformAdmin === false) {
    return (
      <div className="space-y-6">
        <div>
          <span className="section-label">Platform Ops · Restricted</span>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight mt-0.5">
            Worker fleet &amp; platform operations
          </h1>
        </div>
        <EmptyState
          icon={ShieldAlert}
          title="Platform administrator role required"
          description="Global worker queues, circuit breakers, DLQ replay, and abuse blocklists are restricted to platform administrators."
          action={
            <Link
              href="/dashboard/scans"
              className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover"
            >
              View workspace scans
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="section-label">Platform Ops · Admin Console</span>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight mt-0.5">
            Worker fleet, circuit breakers &amp; rule registry
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Live queue telemetry, emergency circuit breakers, dead-letter recovery, and pinned rule packs.
          </p>
        </div>
        <Link
          href="/trust/security"
          className="min-h-11 sm:min-h-8 inline-flex items-center text-sm text-accent hover:underline"
        >
          Security Architecture →
        </Link>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadOps()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {msg && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {msg}
        </div>
      )}

      <Tabs
        ariaLabel="Platform operations console sections"
        idPrefix="ops-console"
        options={OPS_TABS}
        value={tab}
        onChange={setTab}
        variant="underline"
      />

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <>
          {tab === "fleet" && (
            <div className="space-y-5">
              <section className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="lg:pr-5 lg:border-r border-subtle">
                  <div className="section-label">Active scans (global)</div>
                  <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
                    {fleet?.active_scans ?? 0}
                  </div>
                </div>
                <div className="lg:pr-5 lg:border-r border-subtle">
                  <div className="section-label">Egress isolation</div>
                  <div className="text-xl font-semibold text-status-verified-fg mt-1">Isolated egress</div>
                </div>
                <div className="lg:pr-5 lg:border-r border-subtle">
                  <div className="section-label">Container lifecycle</div>
                  <div className="text-xl font-semibold text-ink-primary mt-1">Ephemeral</div>
                </div>
                <div>
                  <div className="section-label">Response ceiling</div>
                  <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">5 MiB</div>
                </div>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="rounded-lg border border-subtle bg-sheet overflow-hidden">
                  <div className="px-4 py-3 border-b border-subtle flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-accent" aria-hidden="true" />
                    <h2 className="text-base font-medium text-ink-primary">Worker Queues</h2>
                  </div>
                  <div className="divide-y divide-subtle text-sm">
                    {(fleet?.pools || []).map((p) => (
                      <div key={p.name} className="p-4 flex items-center justify-between gap-3">
                        <span className="font-mono text-xs text-ink-primary font-semibold">{p.name}</span>
                        <div className="text-right text-xs">
                          <span className="text-ink-secondary capitalize">{p.status.replace(/_/g, " ")}</span>
                          <span className="text-ink-muted tabular-nums ml-2">Queue {p.queue_depth}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-lg border border-subtle bg-sheet overflow-hidden">
                  <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
                    <h2 className="text-base font-medium text-ink-primary">Recent Workspace Dispatches</h2>
                    <Link href="/dashboard/scans" className="text-xs font-medium text-accent hover:underline">
                      All runs
                    </Link>
                  </div>
                  <div className="divide-y divide-subtle text-sm">
                    {scans.slice(0, 6).map((s) => (
                      <Link
                        key={s.id}
                        href={`/dashboard/scan/${s.id}`}
                        className="px-4 py-3 min-h-11 flex items-center justify-between gap-3 hover:bg-elevated"
                      >
                        <div className="min-w-0">
                          <div className="text-ink-primary flex items-center gap-2">
                            <span className="font-mono text-xs">{s.id.slice(0, 8)}</span>
                            <span className="text-ink-muted">·</span>
                            <span>{s.mode}</span>
                          </div>
                          <div className="text-xs text-ink-muted tabular-nums">{formatDateUtc(s.created_at)}</div>
                        </div>
                        <span className="text-xs font-medium text-ink-secondary shrink-0">
                          {formatScanStatus(s.state)}
                        </span>
                      </Link>
                    ))}
                    {scans.length === 0 && (
                      <div className="p-6 text-center text-sm text-ink-muted">No recent dispatches.</div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {tab === "breakers" && (
            <div className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle">
              {breakers.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">No circuit breakers configured.</div>
              ) : (
                breakers.map((cb) => (
                  <div key={cb.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded-tag bg-elevated border border-subtle uppercase text-ink-muted">
                          {cb.scope_type}
                        </span>
                        <span className="font-semibold text-sm text-ink-primary">{cb.scope_key}</span>
                      </div>
                      <p className="text-ink-secondary">
                        {cb.reason || "No reason"} · {formatDateUtc(cb.updated_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={
                          cb.state === "open"
                            ? "text-status-critical-fg font-semibold"
                            : "text-status-verified-fg font-semibold"
                        }
                      >
                        {cb.state.toUpperCase()}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === cb.id}
                        onClick={() => void toggleBreaker(cb)}
                      >
                        {cb.state === "open" ? "Close breaker" : "Trip kill switch"}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "dlq" && (
            <div className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle">
              {dlq.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">Dead-letter queue is empty.</div>
              ) : (
                dlq.map((job) => (
                  <div key={job.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-mono text-sm text-ink-primary font-semibold">
                        {job.id.slice(0, 8)} · {job.task_name}
                      </div>
                      <p className="text-ink-secondary">
                        Queue: {job.queue_name} · Attempts: {job.attempts} · {job.error}
                      </p>
                      <p className="text-ink-muted">{formatDateUtc(job.created_at)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={Boolean(job.replayed_at)}
                      loading={busyId === job.id}
                      onClick={() => void replayDlq(job)}
                    >
                      {job.replayed_at ? "Replayed" : "Replay job"}
                    </Button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "abuse" && (
            <div className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle">
              {abuse.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">No abuse reports recorded.</div>
              ) : (
                abuse.map((rep) => (
                  <div key={rep.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm text-ink-primary font-semibold">{rep.domain}</span>
                        <span className="px-1.5 py-0.5 rounded-tag bg-elevated border border-subtle uppercase text-ink-muted">
                          {rep.status}
                        </span>
                      </div>
                      <p className="text-ink-secondary">{rep.reason}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "rules" && (
            <div className="rounded-inner border border-subtle bg-sheet overflow-x-auto">
              {rulePacks.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">No rule pack overrides registered.</div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-elevated border-b border-subtle text-ink-muted">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Engine</th>
                      <th className="py-2.5 px-4 font-medium">Version</th>
                      <th className="py-2.5 px-4 font-medium">Digest</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {rulePacks.map((rp) => (
                      <tr key={rp.id}>
                        <td className="py-2.5 px-4 font-medium text-ink-primary">{rp.engine}</td>
                        <td className="py-2.5 px-4 font-mono text-accent">{rp.version}</td>
                        <td className="py-2.5 px-4 font-mono text-ink-muted">{rp.digest}</td>
                        <td className="py-2.5 px-4">
                          <span className={rp.is_active ? "text-status-verified-fg" : "text-ink-muted"}>
                            {rp.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
