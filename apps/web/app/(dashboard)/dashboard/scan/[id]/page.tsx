"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Download, FileText, MinusCircle, XCircle } from "lucide-react";
import { apiJson, apiRequest } from "@/lib/api-client";
import {
  formatCheckState,
  formatDateUtc,
  formatEngineName,
  formatEngineOutcome,
  formatScanStatus,
  formatStopReason,
  normalizeList,
} from "@/lib/api-utils";
import { downloadBlobSafe } from "@/lib/download";
import { computeEngineExecutionCoverage } from "@/lib/scoring";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ScoreGauge } from "@/components/ui/score-gauge";
import { CoverageMeter } from "@/components/coverage-meter";
import { PartialCoverageBanner } from "@/components/ui/partial-coverage-banner";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { TelemetryCardSkeleton } from "@/components/ui/skeleton";

interface ScanStatus {
  id: string;
  state: string;
  coverage_pct: number | null;
  coverage_status?: string;
  risk_score: number | null;
  formula_version: string;
  stop_reason?: string | null;
  assets_discovered?: number;
  engines_completed?: number;
  engines_total?: number;
  active_engine?: string | null;
  category_scores?: {
    completed_applicable?: number;
    planned_applicable?: number;
    coverage_pct?: number | null;
  };
}

interface EngineJob {
  id: string;
  engine: string;
  engine_version: string;
  state: string;
  error?: string;
}

interface ScanEvent {
  id: string;
  event_type: string;
  actor_service?: string;
  created_at: string;
}

interface FindingItem {
  id: string;
  rule_id: string;
  engine?: string;
  title: string;
  severity: string;
  verification?: string;
}

interface ReportSummary {
  id: string;
  sha256?: string;
  status?: string;
}

const TERMINAL_STATES = new Set([
  "completed",
  "completed_with_warnings",
  "partial",
  "failed",
  "cancelled",
  "rejected",
  "expired",
]);

const MAX_CONSECUTIVE_POLL_ERRORS = 4;
const BASE_POLL_MS = 3500;
const MAX_POLL_MS = 30000;

const PIPELINE_STAGES = [
  { key: "queued", label: "Queued" },
  { key: "validating", label: "SSRF & Scope" },
  { key: "discovering", label: "Crawler" },
  { key: "scanning", label: "15 Engines" },
  { key: "normalizing", label: "Scoring" },
  { key: "reporting", label: "PDF Build" },
  { key: "completed", label: "Complete" },
];

const STOP_REASONS: Readonly<Record<string, string>> = {
  cancelled: "Cancelled — scan aborted by workspace operator before completion.",
  expired: "Expired — scan budget window elapsed before all stages completed.",
  rejected: "Policy rejected — SSRF or scope guardrails blocked target egress.",
};

function resolveFailureReason(events: ScanEvent[], engines: EngineJob[]): string {
  const text = [...events.map((e) => e.event_type), ...engines.map((e) => e.error || "")]
    .join(" ")
    .toLowerCase();
  if (text.includes("circuit")) return "Circuit breaker tripped — target protection halted remaining jobs.";
  if (text.includes("auth") || text.includes("401")) return "Authentication expired — re-verify test identity credentials.";
  if (text.includes("policy") || text.includes("ssrf") || text.includes("scope")) {
    return "Policy rejected — target or egress rule violated bounded audit policy.";
  }
  if (text.includes("budget") || text.includes("timeout") || text.includes("limit")) {
    return "Budget exhausted — scan exceeded page, duration, or request cap.";
  }
  if (text.includes("429") || text.includes("503") || text.includes("refus") || text.includes("waf")) {
    return "Target refusal — upstream target returned 429/503 or closed connections.";
  }
  return "Infrastructure failure — worker or storage dependency interrupted the run.";
}

function resolveStopReason(status: ScanStatus, events: ScanEvent[], engines: EngineJob[]): string | null {
  const s = status.state.toLowerCase();
  if (s === "completed") return null;
  const rawStop = (status.stop_reason || "").trim().toLowerCase();
  if (rawStop && !rawStop.includes("completed")) {
    const explicit = formatStopReason(status.stop_reason);
    if (explicit) return explicit;
  }
  if (STOP_REASONS[s]) return STOP_REASONS[s];
  if (s !== "failed") return null;
  return resolveFailureReason(events, engines);
}

function stageIndexForState(state: string): number {
  if (state === "completed" || state === "completed_with_warnings" || state === "partial") return 6;
  const idx = PIPELINE_STAGES.findIndex((s) => s.key === state);
  return idx >= 0 ? idx : 0;
}

function renderEngineStateIcon(state: string) {
  if (state === "completed" || state === "passed") {
    return <CheckCircle2 className="w-4 h-4 text-status-verified-fg shrink-0" aria-label="Completed" />;
  }
  if (state === "failed") {
    return <AlertCircle className="w-4 h-4 text-status-critical-fg shrink-0" aria-label="Failed" />;
  }
  if (state === "running" || state === "queued") {
    return <Clock className="w-4 h-4 text-accent shrink-0" aria-label="In progress" />;
  }
  return <MinusCircle className="w-4 h-4 text-status-untested-fg shrink-0" aria-label={formatCheckState(state)} />;
}

export default function ScanDetailPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [engines, setEngines] = useState<EngineJob[]>([]);
  const [events, setEvents] = useState<ScanEvent[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [findingsTotal, setFindingsTotal] = useState<number>(0);
  const [reportInfo, setReportInfo] = useState<ReportSummary | null>(null);
  const [widgetWarnings, setWidgetWarnings] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [pollingPaused, setPollingPaused] = useState(false);
  const [error, setError] = useState("");

  const pollErrorsRef = useRef(0);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async (): Promise<{ state: string | null; ok: boolean }> => {
    const [stRes, engRes, evRes, repsRes, fndsRes] = await Promise.allSettled([
      apiJson<ScanStatus>(`/api/v1/scans/${scanId}/status`),
      apiJson<unknown>(`/api/v1/scans/${scanId}/engines`),
      apiJson<unknown>(`/api/v1/scans/${scanId}/events`),
      apiJson<unknown>(`/api/v1/reports?scan_id=${scanId}`),
      apiJson<unknown>(`/api/v1/findings?scan_id=${scanId}&limit=10`),
    ]);

    const warnings: string[] = [];

    if (engRes.status === "fulfilled") {
      try {
        setEngines(normalizeList<EngineJob>(engRes.value));
      } catch {
        warnings.push("Engine matrix response could not be parsed.");
      }
    } else {
      warnings.push("Engine matrix unavailable.");
    }

    if (evRes.status === "fulfilled") {
      try {
        setEvents(normalizeList<ScanEvent>(evRes.value));
      } catch {
        warnings.push("Event log unavailable.");
      }
    } else {
      warnings.push("Event telemetry stream unavailable.");
    }

    if (repsRes.status === "fulfilled") {
      try {
        const list = normalizeList<ReportSummary>(repsRes.value);
        setReportInfo(list.length > 0 ? list[0] : null);
      } catch {
        warnings.push("Report summary unavailable.");
      }
    }

    if (fndsRes.status === "fulfilled") {
      try {
        const list = normalizeList<FindingItem>(fndsRes.value);
        setFindings(list);
        const totalVal =
          typeof fndsRes.value === "object" &&
          fndsRes.value !== null &&
          typeof (fndsRes.value as { total?: unknown }).total === "number"
            ? (fndsRes.value as { total: number }).total
            : list.length;
        setFindingsTotal(totalVal);
      } catch {
        warnings.push("Findings preview unavailable.");
      }
    } else {
      warnings.push("Findings preview unavailable.");
    }

    setWidgetWarnings(warnings);

    if (stRes.status === "fulfilled") {
      setStatus(stRes.value);
      pollErrorsRef.current = 0;
      setPollingPaused(false);
      setError("");
      return { state: stRes.value.state, ok: true };
    }

    pollErrorsRef.current += 1;
    const reason = stRes.reason;
    setError(reason instanceof Error ? reason.message : "Failed to load scan telemetry");
    return { state: null, ok: false };
  }, [scanId]);

  useEffect(() => {
    let cancelled = false;

    function clearTimer() {
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    }

    async function runPoll() {
      const outcome = await refresh();
      if (cancelled) return;
      if (outcome.state && TERMINAL_STATES.has(outcome.state)) {
        return;
      }
      if (!outcome.ok && pollErrorsRef.current >= MAX_CONSECUTIVE_POLL_ERRORS) {
        setPollingPaused(true);
        return;
      }
      const delay = outcome.ok
        ? BASE_POLL_MS
        : Math.min(BASE_POLL_MS * 2 ** pollErrorsRef.current, MAX_POLL_MS);
      pollTimerRef.current = setTimeout(runPoll, delay);
    }

    pollErrorsRef.current = 0;
    setPollingPaused(false);
    void runPoll();

    return () => {
      cancelled = true;
      clearTimer();
    };
  }, [refresh]);

  async function handleConfirmCancel() {
    setCancelling(true);
    setError("");
    try {
      const res = await apiRequest(`/api/v1/scans/${scanId}/cancel`, { method: "POST" });
      if (!res.ok) {
        throw new Error(`Unable to cancel scan (HTTP ${res.status}).`);
      }
      setCancelModalOpen(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel scan run");
    } finally {
      setCancelling(false);
    }
  }

  async function handleGeneratePdf() {
    setExporting(true);
    setError("");
    try {
      const res = await apiJson<ReportSummary>(`/api/v1/scans/${scanId}/reports`, {
        method: "POST",
      });
      setReportInfo(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate frozen PDF");
    } finally {
      setExporting(false);
    }
  }

  async function handleDownloadPdf(reportId: string) {
    setDownloading(true);
    setError("");
    try {
      const res = await apiRequest(`/api/v1/reports/${reportId}/download`);
      if (!res.ok) {
        throw new Error(`PDF download failed (HTTP ${res.status}).`);
      }
      const blob = await res.blob();
      downloadBlobSafe(blob, `scan-${scanId.slice(0, 8)}-report.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download frozen PDF");
    } finally {
      setDownloading(false);
    }
  }

  async function handleRetryPoll() {
    pollErrorsRef.current = 0;
    setPollingPaused(false);
    await refresh();
  }

  const isTerminal = status ? TERMINAL_STATES.has(status.state) : false;
  const currentStage = stageIndexForState(status?.state || "queued");
  const engineCoverage = computeEngineExecutionCoverage(engines.map((e) => ({ status: e.state })));
  const backendPlanned = status?.category_scores?.planned_applicable ?? 0;
  const backendCompleted = status?.category_scores?.completed_applicable ?? 0;
  const useBackendRuleCoverage = backendPlanned > 0 || (isTerminal && status?.coverage_pct !== null);
  const effectiveCoveragePct = useBackendRuleCoverage
    ? status?.coverage_pct ?? null
    : engines.length > 0
    ? engineCoverage.percent
    : status?.coverage_pct ?? null;
  const effectiveCompleted = useBackendRuleCoverage
    ? backendCompleted
    : engineCoverage.completedApplicable;
  const effectivePlanned = useBackendRuleCoverage
    ? backendPlanned
    : engineCoverage.plannedApplicable;
  const unexecutedCount = useBackendRuleCoverage
    ? Math.max(0, effectivePlanned - effectiveCompleted)
    : engineCoverage.notTested + engineCoverage.skipped + engineCoverage.failed;
  const stopReason = status ? resolveStopReason(status, events, engines) : null;
  const reportReady = !reportInfo?.status || reportInfo.status.toLowerCase() === "ready";

  const subnav = buildScanSubnav(scanId, {
    engines: engines.length,
    findings: findingsTotal,
  });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href="/dashboard/scans"
              className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary transition-colors duration-quick"
            >
              ← Scans
            </Link>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">
                Scan Detail
              </h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-elevated border border-subtle text-accent">
                {scanId.slice(0, 8)}
              </span>
              {status && (
                <span className="text-xs font-medium px-2 py-0.5 rounded border border-strong text-ink-secondary">
                  {formatScanStatus(status.state)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isTerminal && (
              <Button variant="destructive" size="sm" onClick={() => setCancelModalOpen(true)}>
                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Cancel run
              </Button>
            )}
            <Link
              href={`/dashboard/scan/${scanId}/compare`}
              className="h-8 min-h-[44px] sm:min-h-[32px] px-3 rounded-md border border-strong text-xs font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
            >
              Compare runs
            </Link>
            {reportInfo ? (
              <Button
                size="sm"
                loading={downloading}
                disabled={!reportReady}
                onClick={() => handleDownloadPdf(reportInfo.id)}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download PDF
              </Button>
            ) : (
              <Button size="sm" loading={exporting} onClick={handleGeneratePdf}>
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                Export PDF report
              </Button>
            )}
          </div>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Scan detail navigation" />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            {error}
            {pollingPaused ? " Live polling paused after repeated errors." : ""}
          </span>
          <button
            type="button"
            onClick={handleRetryPoll}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry now
          </button>
        </div>
      )}

      {widgetWarnings.length > 0 && !error && (
        <div
          role="status"
          className="rounded-md bg-elevated border border-subtle px-3.5 py-2 text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2"
        >
          <span>Partial load: {widgetWarnings.join(" ")}</span>
          <button type="button" onClick={handleRetryPoll} className="text-accent hover:underline font-medium">
            Retry widgets
          </button>
        </div>
      )}

      {stopReason && (
        <div
          role="status"
          className="rounded-md bg-status-medium-bg border border-status-medium-border px-3.5 py-2.5 text-sm text-ink-primary flex flex-wrap items-center gap-2"
        >
          <span className="px-2 py-0.5 rounded-tag bg-elevated border border-status-medium-border text-xs font-semibold text-status-medium-fg">
            Stop reason
          </span>
          <span>{stopReason}</span>
        </div>
      )}

      {unexecutedCount > 0 && (
        <PartialCoverageBanner
          notTestedCount={unexecutedCount}
          message={`${effectiveCompleted} of ${effectivePlanned} applicable checks completed (${
            typeof effectiveCoveragePct === "number" ? `${effectiveCoveragePct.toFixed(1)}%` : "N/A"
          }). ${unexecutedCount} marked Not tested or skipped.`}
          actionHref={`/dashboard/scan/${scanId}/coverage`}
          actionLabel="Inspect coverage math"
        />
      )}

      <section className="rounded-lg bg-sheet border border-subtle p-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {PIPELINE_STAGES.map((stage, idx) => {
            const done = idx < currentStage || (isTerminal && idx === 6 && status?.state === "completed");
            const active = idx === currentStage && !isTerminal;
            return (
              <div
                key={stage.key}
                className={`rounded-md px-2.5 py-2 border text-xs flex items-center gap-2 ${
                  active
                    ? "bg-interactive border-accent-border text-ink-primary"
                    : done
                    ? "bg-elevated border-strong text-status-verified-fg"
                    : "bg-canvas border-subtle text-ink-muted"
                }`}
              >
                <span className="tabular-nums text-xs">0{idx + 1}</span>
                <span className="truncate font-medium">{stage.label}</span>
              </div>
            );
          })}
        </div>
        {status && !isTerminal && (
          <div
            role="status"
            className="text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-subtle tabular-nums"
          >
            <span>
              {status.state === "discovering"
                ? `Discovering same-origin pages (${status.assets_discovered ?? 0} found so far)…`
                : status.active_engine
                ? `Running ${formatEngineName(status.active_engine)} · ${status.assets_discovered ?? 0} page(s) crawled`
                : `Stage: ${formatScanStatus(status.state)} · ${status.assets_discovered ?? 0} page(s) crawled`}
            </span>
            <span className="font-mono text-accent">
              {status.engines_completed ?? 0}/{Math.max(status.engines_total ?? 0, engines.length)} engines finished
            </span>
          </div>
        )}
      </section>

      {!status ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TelemetryCardSkeleton />
          <TelemetryCardSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ScoreGauge score={status.risk_score} formulaVersion={status.formula_version} />
          <CoverageMeter
            coveragePct={effectiveCoveragePct}
            completedApplicable={effectiveCompleted}
            plannedApplicable={effectivePlanned}
          />
        </div>
      )}

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink-primary">Engine coverage</h2>
            <Link
              href={`/dashboard/scan/${scanId}/engines`}
              className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
            >
              View 15-engine matrix →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {engines.map((e) => {
              const engineFindingsCount = findings.filter((f) => f.engine === e.engine).length;
              return (
                <div
                  key={e.id}
                  className="rounded-md bg-sheet border border-subtle p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink-primary">
                    <span className="truncate">{formatEngineName(e.engine)}</span>
                    {renderEngineStateIcon(e.state)}
                  </div>
                  <div className="text-xs text-ink-muted tabular-nums font-mono">
                    v{e.engine_version}{" "}
                    <span className="font-sans">
                      · {formatEngineOutcome(e.state, e.state === "completed" ? engineFindingsCount : undefined)}
                    </span>
                  </div>
                </div>
              );
            })}
            {engines.length === 0 && (
              <div className="col-span-full py-6 text-center text-sm text-ink-muted rounded-lg border border-subtle bg-sheet">
                Waiting for orchestrator to dispatch engine jobs…
              </div>
            )}
          </div>
        </div>

        <aside className="lg:col-span-5 space-y-5">
          <div className="rounded-lg bg-sheet border border-subtle p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-primary tabular-nums">
                Findings detected ({findingsTotal})
              </h2>
              <Link
                href={`/dashboard/scan/${scanId}/findings`}
                className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="divide-y divide-subtle">
              {findings.slice(0, 5).map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/findings/${f.id}`}
                  className="py-2.5 min-h-[44px] sm:min-h-[36px] flex flex-wrap items-center justify-between gap-2 hover:bg-interactive/50 rounded px-1.5 -mx-1.5 transition-colors duration-quick"
                >
                  <span className="text-sm text-ink-primary truncate min-w-0 flex-1">{f.title}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <SeverityBadge severity={f.severity} />
                    <VerificationBadge verification={f.verification || "not_tested"} />
                  </div>
                </Link>
              ))}
              {findings.length === 0 && (
                <div className="py-3 text-xs text-ink-muted">
                  No findings recorded yet. Check Coverage to verify which checks executed.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg bg-sheet border border-subtle p-4 space-y-3">
            <h2 className="text-sm font-semibold text-ink-primary">Execution telemetry log</h2>
            <div className="divide-y divide-subtle max-h-60 overflow-y-auto">
              {events.slice(0, 12).map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary truncate">{(ev.event_type || "event").replace(/_/g, " ")}</span>
                  <span className="text-ink-muted shrink-0 tabular-nums whitespace-nowrap">
                    {formatDateUtc(ev.created_at)}
                  </span>
                </div>
              ))}
              {events.length === 0 && (
                <div className="py-3 text-xs text-ink-muted">No events streamed yet.</div>
              )}
            </div>
          </div>
        </aside>
      </section>

      <Modal
        open={cancelModalOpen}
        onClose={() => {
          if (!cancelling) setCancelModalOpen(false);
        }}
        title="Cancel active scan run?"
        description="Stopping this run aborts pending engine jobs. Completed observations remain in the evidence ledger."
        footer={
          <>
            <Button variant="outline" disabled={cancelling} onClick={() => setCancelModalOpen(false)}>
              Keep running
            </Button>
            <Button variant="destructive" loading={cancelling} onClick={handleConfirmCancel}>
              Cancel scan
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary leading-relaxed">
          Scan <span className="font-mono text-xs text-ink-primary">{scanId.slice(0, 8)}</span> is currently{" "}
          <span className="font-medium text-ink-primary">
            {formatScanStatus(status?.state || "running")}
          </span>
          . This action cannot be resumed once stopped; you will need to start a new scan run.
        </p>
      </Modal>
    </div>
  );
}
