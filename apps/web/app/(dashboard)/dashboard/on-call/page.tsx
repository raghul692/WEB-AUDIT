"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, RefreshCw, RotateCw, XCircle } from "lucide-react";
import { apiJson, apiRequest } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { CodeWell } from "@/components/ui/code-well";

interface ScanRun {
  id: string;
  mode: string;
  state: string;
  risk_score: number | null;
  coverage_pct: number | null;
  formula_version: string;
}

interface FindingItem {
  id: string;
  rule_id: string;
  title: string;
  severity: string;
  verification: string;
  status: string;
  affected_asset: string;
  description: string;
}

const ACTIVE_STATES = new Set([
  "queued",
  "validating",
  "discovering",
  "scanning",
  "normalizing",
  "reporting",
]);

function formatScanStatus(state: string): string {
  const cleaned = state.trim().replace(/[_-]+/g, " ");
  if (!cleaned) return "Unknown";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

function pickPriorityFinding(items: FindingItem[]): FindingItem | null {
  const open = items.filter((f) => !["resolved", "false_positive"].includes(f.status));
  return (
    open.find((f) => f.severity === "critical") ||
    open.find((f) => f.severity === "high") ||
    open[0] ||
    null
  );
}

export default function MobileOnCallIncidentTriagePage() {
  const router = useRouter();
  const [scan, setScan] = useState<ScanRun | null>(null);
  const [finding, setFinding] = useState<FindingItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [actionError, setActionError] = useState("");
  const [connectionWarning, setConnectionWarning] = useState("");

  const loadLive = useCallback(async () => {
    try {
      const [sRes, fRes] = await Promise.all([
        apiJson<unknown>("/api/v1/scans?limit=5"),
        apiJson<unknown>("/api/v1/findings?limit=25"),
      ]);
      const runs = normalizeList<ScanRun>(sRes);
      const active = runs.find((r) => ACTIVE_STATES.has(r.state)) || runs[0] || null;
      setScan(active);
      setFinding(pickPriorityFinding(normalizeList<FindingItem>(fRes)));
      setConnectionWarning("");
    } catch (err) {
      setConnectionWarning(
        err instanceof Error
          ? `Live telemetry interrupted: ${err.message}`
          : "Live telemetry interrupted. Retrying automatically."
      );
    }
  }, []);

  useEffect(() => {
    loadLive();
    const timer = setInterval(loadLive, 5000);
    return () => clearInterval(timer);
  }, [loadLive]);

  async function handleConfirmCancelScan() {
    if (!scan) return;
    setBusy(true);
    setActionError("");
    setMsg("");
    try {
      await apiRequest(`/api/v1/scans/${scan.id}/cancel`, { method: "POST" });
      setCancelModalOpen(false);
      setMsg("Cancellation dispatched for active run.");
      await loadLive();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to cancel active scan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestRetest() {
    if (!finding) return;
    setBusy(true);
    setActionError("");
    setMsg("");
    try {
      const res = await apiJson<{ retest_scan_id: string }>(`/api/v1/findings/${finding.id}/retests`, {
        method: "POST",
      });
      router.push(`/dashboard/scan/${res.retest_scan_id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to request compatible retest.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkInProgress() {
    if (!finding) return;
    setBusy(true);
    setActionError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/findings/${finding.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "in_progress", rationale: "Triaged from On-Call Monitor" }),
      });
      setMsg("Finding marked In Progress.");
      await loadLive();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update finding status.");
    } finally {
      setBusy(false);
    }
  }

  const isActiveRun = Boolean(scan && ACTIVE_STATES.has(scan.state));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="section-label">On-call incident triage &amp; live monitor</div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Active Run &amp; Priority Triage
          </h1>
        </div>
        <Button variant="outline" size="sm" onClick={loadLive}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh telemetry
        </Button>
      </header>

      {connectionWarning && (
        <div
          role="alert"
          className="rounded-md bg-status-medium-bg border border-status-medium-border px-4 py-2.5 text-sm text-status-medium-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{connectionWarning}</span>
          </span>
          <Button variant="outline" size="sm" onClick={loadLive}>
            Retry now
          </Button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-2.5 text-sm text-status-critical-fg"
        >
          {actionError}
        </div>
      )}

      {msg && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-4 py-2.5 text-sm text-status-verified-fg"
        >
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {scan ? (
          <section className="rounded-outer panel-machined border border-subtle p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-medium text-accent flex items-center gap-2">
                <span className="font-mono">{scan.id.slice(0, 8)}</span>
                {scan.mode && (
                  <>
                    <span className="text-ink-muted" aria-hidden="true">·</span>
                    <span className="text-ink-primary">{scan.mode}</span>
                  </>
                )}
              </div>
              <span className="px-2 py-0.5 rounded bg-elevated border border-subtle text-xs font-medium text-ink-secondary">
                {formatScanStatus(scan.state)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-md bg-elevated border border-subtle p-3.5">
                <div className="section-label">Security Posture Index</div>
                <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
                  {scan.risk_score !== null ? `${scan.risk_score.toFixed(1)} / 100` : "N/A"}
                </div>
              </div>
              <div className="rounded-md bg-elevated border border-subtle p-3.5">
                <div className="section-label">Coverage</div>
                <div className="text-xl font-semibold text-accent mt-1 tabular-nums">
                  {scan.coverage_pct !== null ? `${scan.coverage_pct.toFixed(1)}%` : "N/A"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <Link
                href={`/dashboard/scan/${scan.id}`}
                className="flex-1 min-h-11 rounded-md border border-strong text-sm font-medium text-ink-primary flex items-center justify-center hover:bg-interactive transition-colors duration-quick px-4"
              >
                Open Scan Detail
              </Link>
              {isActiveRun && (
                <Button
                  variant="destructive"
                  onClick={() => setCancelModalOpen(true)}
                  loading={busy}
                  className="min-h-11"
                >
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                  Cancel Run
                </Button>
              )}
            </div>
          </section>
        ) : (
          <section className="rounded-lg bg-sheet border border-subtle p-6 text-center text-sm text-ink-muted">
            No recent scan runs available for monitoring.
          </section>
        )}

        {finding ? (
          <section className="rounded-outer panel-machined border border-strong p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={finding.severity} />
              <VerificationBadge verification={finding.verification} />
              <span className="text-xs font-medium text-accent">{finding.rule_id}</span>
            </div>

            <div>
              <h2 className="text-base font-medium text-ink-primary">{finding.title}</h2>
              <p className="font-mono text-xs text-ink-muted mt-1 break-all">
                {finding.affected_asset}
              </p>
            </div>

            <CodeWell
              label="Sanitized Summary"
              lines={[
                { text: finding.description || "Observation captured by bounded audit engine." },
                { text: "credentials: [redacted]" },
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Button onClick={handleRequestRetest} loading={busy} className="w-full min-h-11">
                <RotateCw className="w-4 h-4" aria-hidden="true" />
                Request Compatible Retest
              </Button>
              <Button
                variant="outline"
                onClick={handleMarkInProgress}
                loading={busy}
                className="w-full min-h-11"
              >
                Mark In Progress
              </Button>
            </div>
          </section>
        ) : (
          <section className="rounded-lg bg-sheet border border-subtle p-6 text-center text-sm text-ink-muted">
            No open critical or high incidents requiring on-call triage.
          </section>
        )}
      </div>

      <Modal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="Cancel active scan run?"
        description="Stopping this run ends pending engine checks immediately. Partial evidence already captured will remain available."
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelModalOpen(false)} disabled={busy}>
              Keep running
            </Button>
            <Button variant="destructive" onClick={handleConfirmCancelScan} loading={busy}>
              Confirm cancellation
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary">
          Run{" "}
          <span className="font-mono text-ink-primary">{scan?.id.slice(0, 8) || "active"}</span>{" "}
          will be transitioned to cancelled state on the worker queue.
        </p>
      </Modal>
    </div>
  );
}
