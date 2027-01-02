"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { apiJson, apiRequest } from "@/lib/api-client";
import {
  formatDateUtc,
  formatScanStatus,
  formatStopReason,
  normalizeList,
} from "@/lib/api-utils";
import { downloadBlobSafe } from "@/lib/download";
import { computeEngineExecutionCoverage } from "@/lib/scoring";
import { buildScanSubnav } from "@/lib/subnav";
import { formatElapsedTimer, formatTelemetryEventLabel } from "@/features/scans/scan-profile-manifest";
import { ScanPipelineStepper } from "@/features/scans/components/scan-pipeline-stepper";
import { ScanKpiBand, type SeverityBreakdown } from "@/features/scans/components/scan-kpi-band";
import {
  EngineExecutionMatrix,
  type EngineJobRow,
} from "@/features/scans/components/engine-execution-matrix";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { PartialCoverageBanner } from "@/components/ui/partial-coverage-banner";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { Skeleton } from "@/components/ui/skeleton";

interface ScanStatus {
  id: string;
  state: string;
  coverage_pct: number | null;
  coverage_status?: string;
  risk_score: number | null;
  formula_version: string;
  stop_reason?: string | null;
  completed_at?: string | null;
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

interface ScanRunMeta {
  id: string;
  target_id: string;
  mode: string;
  started_at?: string;
  completed_at?: string | null;
  created_at?: string;
}

interface TargetMeta {
  id: string;
  domain: string;
  url: string;
  verified?: boolean;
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

const SEVERITY_ORDER: Readonly<Record<string, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  informational: 4,
};

const MAX_CONSECUTIVE_POLL_ERRORS = 4;
const BASE_POLL_MS = 3500;
const MAX_POLL_MS = 30000;

const STOP_REASONS: Readonly<Record<string, string>> = {
  cancelled: "Cancelled — scan aborted by workspace operator before completion.",
  expired: "Expired — scan budget window elapsed before all stages completed.",
  rejected: "Policy rejected — SSRF or scope guardrails blocked target egress.",
};

function resolveFailureReason(events: ScanEvent[], engines: EngineJobRow[]): string {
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

function resolveStopReason(status: ScanStatus, events: ScanEvent[], engines: EngineJobRow[]): string | null {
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

function statusPillClasses(state: string): string {
  const s = state.toLowerCase();
  if (s === "completed") {
    return "bg-status-verified-bg border-status-verified-border text-status-verified-fg";
  }
  if (s === "completed_with_warnings" || s === "partial") {
    return "bg-status-medium-bg border-status-medium-border text-status-medium-fg";
  }
  if (s === "failed" || s === "rejected" || s === "cancelled" || s === "expired") {
    return "bg-status-critical-bg border-status-critical-border text-status-critical-fg";
  }
  return "bg-accent-soft border-accent-border text-accent";
}

function eventDotClass(eventType: string): string {
  const lower = eventType.toLowerCase();
  if (lower.includes("fail") || lower.includes("reject") || lower.includes("cancel")) {
    return "bg-status-critical-fg";
  }
  if (lower.includes("complet") || lower.includes("validat")) {
    return "bg-status-verified-fg";
  }
  return "bg-action";
}

function formatStartTimeUtc(iso: string | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} UTC`;
}

export default function ScanDetailPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [scanMeta, setScanMeta] = useState<ScanRunMeta | null>(null);
  const [targetMeta, setTargetMeta] = useState<TargetMeta | null>(null);
  const [headerLoading, setHeaderLoading] = useState(true);

  const [engines, setEngines] = useState<EngineJobRow[]>([]);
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
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const pollErrorsRef = useRef(0);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Resolve scan run metadata & target host once (or until resolved)
  useEffect(() => {
    let active = true;
    setHeaderLoading(true);

    async function loadTargetIdentity() {
      try {
        const run = await apiJson<ScanRunMeta>(`/api/v1/scans/${scanId}`);
        if (!active) return;
        if (run && typeof run === "object") {
          setScanMeta(run);
          if (run.target_id) {
            try {
              const target = await apiJson<TargetMeta>(`/api/v1/targets/${run.target_id}`);
              if (active && target && target.domain) {
                setTargetMeta(target);
              }
            } catch {
              // Graceful fallback to Run ID if target lookup fails
            }
          }
        }
      } catch {
        // Graceful fallback to Run ID if scan meta lookup fails
      } finally {
        if (active) setHeaderLoading(false);
      }
    }

    void loadTargetIdentity();
    return () => {
      active = false;
    };
  }, [scanId]);

  const refresh = useCallback(async (): Promise<{ state: string | null; ok: boolean }> => {
    const [stRes, engRes, evRes, repsRes, fndsRes] = await Promise.allSettled([
      apiJson<ScanStatus>(`/api/v1/scans/${scanId}/status`),
      apiJson<unknown>(`/api/v1/scans/${scanId}/engines`),
      apiJson<unknown>(`/api/v1/scans/${scanId}/events`),
      apiJson<unknown>(`/api/v1/reports?scan_id=${scanId}`),
      apiJson<unknown>(`/api/v1/findings?scan_id=${scanId}&limit=100`),
    ]);

    const warnings: string[] = [];

    if (engRes.status === "fulfilled") {
      try {
        setEngines(normalizeList<EngineJobRow>(engRes.value));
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
      warnings.push("Activity timeline unavailable.");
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
    setError(reason instanceof Error ? reason.message : "Failed to load scan status");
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

  const isTerminal = status ? TERMINAL_STATES.has(status.state) : false;

  // Live 1s ticking elapsed timer strictly derived from real started_at while active
  const startedIso = scanMeta?.started_at || scanMeta?.created_at || events[0]?.created_at;
  const completedIso = status?.completed_at || scanMeta?.completed_at;

  useEffect(() => {
    if (isTerminal || !startedIso) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isTerminal, startedIso]);

  const { elapsedSeconds, durationMs } = useMemo(() => {
    if (!startedIso) return { elapsedSeconds: null, durationMs: null };
    const startMs = Date.parse(startedIso);
    if (Number.isNaN(startMs)) return { elapsedSeconds: null, durationMs: null };
    if (completedIso) {
      const endMs = Date.parse(completedIso);
      if (!Number.isNaN(endMs) && endMs >= startMs) {
        const diff = endMs - startMs;
        return { elapsedSeconds: Math.floor(diff / 1000), durationMs: diff };
      }
    }
    const diff = Math.max(0, nowMs - startMs);
    return { elapsedSeconds: Math.floor(diff / 1000), durationMs: null };
  }, [startedIso, completedIso, nowMs]);

  const { findingsByEngine, severityBreakdown, topFindings } = useMemo(() => {
    const byEngine: Record<string, number> = {};
    const counts: {
      critical: number;
      high: number;
      medium: number;
      low: number;
      informational: number;
    } = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      informational: 0,
    };

    for (const f of findings) {
      if (f.engine) {
        byEngine[f.engine] = (byEngine[f.engine] ?? 0) + 1;
      }
      const sev = (f.severity || "informational").toLowerCase();
      if (sev in counts) {
        counts[sev as keyof typeof counts] += 1;
      } else {
        counts.informational += 1;
      }
    }

    const sorted = [...findings].sort((a, b) => {
      const ra = SEVERITY_ORDER[a.severity?.toLowerCase() || "informational"] ?? 99;
      const rb = SEVERITY_ORDER[b.severity?.toLowerCase() || "informational"] ?? 99;
      return ra - rb;
    });

    return {
      findingsByEngine: byEngine,
      severityBreakdown: counts as SeverityBreakdown,
      topFindings: sorted.slice(0, 5),
    };
  }, [findings]);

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

  async function handleManualRefresh() {
    setManualRefreshing(true);
    try {
      await handleRetryPoll();
    } finally {
      setManualRefreshing(false);
    }
  }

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
  const enginesTotal = status?.engines_total ?? engines.length;
  const enginesCompleted = status?.engines_completed ?? 0;

  const subnav = buildScanSubnav(scanId, {
    engines: engines.length,
    assets: status?.assets_discovered,
    findings: findingsTotal,
  });

  const startedLabel = formatStartTimeUtc(startedIso);
  const modeLabel = scanMeta?.mode === "deep" ? "Deep authorized" : "Public bounded";

  return (
    <div className="space-y-6">
      {/* Domain-First Hero Header + Subnav */}
      <div className="space-y-4">
        <section className="space-y-3">
          <Link
            href="/dashboard/scans"
            className="inline-flex items-center gap-1.5 min-h-[28px] text-xs font-medium text-ink-muted hover:text-ink-primary transition-colors duration-quick"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>All scans</span>
          </Link>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {headerLoading && !targetMeta ? (
                  <Skeleton className="h-7 w-52" />
                ) : targetMeta ? (
                  <h1 className="font-display text-xl sm:text-[26px] leading-[1.18] font-semibold text-ink-primary tracking-[-0.025em] inline-flex items-center gap-2 min-w-0">
                    <span className="truncate">{targetMeta.domain}</span>
                    <a
                      href={targetMeta.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${targetMeta.domain} in new tab`}
                      className="text-ink-muted hover:text-ink-primary transition-colors duration-quick shrink-0"
                    >
                      <ExternalLink className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </h1>
                ) : (
                  <h1 className="font-display text-xl sm:text-[26px] leading-[1.18] font-semibold text-ink-primary tracking-[-0.025em]">
                    Scan {scanId.slice(0, 8)}
                  </h1>
                )}

                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-tag border text-[11px] font-medium ${
                    status
                      ? statusPillClasses(status.state)
                      : "bg-elevated border-subtle text-ink-secondary"
                  }`}
                >
                  {status ? formatScanStatus(status.state) : "Loading"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] text-ink-muted tabular-nums">
                <span>Run {scanId.slice(0, 8)}</span>
                <span aria-hidden="true">·</span>
                <span>{modeLabel}</span>
                {startedLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Started {startedLabel}</span>
                  </>
                )}
                {!isTerminal && elapsedSeconds !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-ink-secondary">
                      Elapsed {formatElapsedTimer(elapsedSeconds)}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Deduplicated Action Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => void handleManualRefresh()}
                loading={manualRefreshing}
                title="Refresh status"
                aria-label="Refresh status"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${manualRefreshing ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </Button>

              {!isTerminal && (
                <Button variant="destructive" size="sm" onClick={() => setCancelModalOpen(true)}>
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel scan</span>
                </Button>
              )}

              {!isTerminal ? (
                <Button type="button" size="sm" variant="secondary" disabled>
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF ready when complete</span>
                </Button>
              ) : reportInfo ? (
                <Button
                  size="sm"
                  variant="default"
                  loading={downloading}
                  disabled={!reportReady}
                  onClick={() => handleDownloadPdf(reportInfo.id)}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download PDF</span>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="default"
                  loading={exporting}
                  onClick={handleGeneratePdf}
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export PDF</span>
                </Button>
              )}
            </div>
          </div>
        </section>

        <ContextSubnav items={subnav} ariaLabel="Scan detail navigation" />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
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
          className="rounded-control bg-elevated border border-subtle px-3.5 py-2 text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2"
        >
          <span>Partial load: {widgetWarnings.join(" ")}</span>
          <button type="button" onClick={handleRetryPoll} className="text-accent hover:underline font-medium">
            Retry widgets
          </button>
        </div>
      )}

      {/* Slim Progress Bar & Phase Strip (or Terminal Summary) */}
      <ScanPipelineStepper
        state={status?.state || "queued"}
        assetsDiscovered={status?.assets_discovered ?? 0}
        enginesCompleted={enginesCompleted}
        enginesTotal={enginesTotal}
        activeEngine={status?.active_engine}
        durationMs={durationMs}
        completedApplicable={effectiveCompleted}
        plannedApplicable={effectivePlanned}
        formulaVersion={status?.formula_version}
      />

      {stopReason && (
        <div
          role="status"
          className="rounded-control bg-status-medium-bg border border-status-medium-border px-3.5 py-2.5 text-xs text-ink-primary flex flex-wrap items-center gap-2"
        >
          <span className="px-1.5 py-0.5 rounded-tag bg-elevated border border-status-medium-border text-[11px] font-semibold text-status-medium-fg">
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

      {/* 4-Column Hairline KPI Summary Band */}
      {!status ? (
        <div className="rounded-outer border border-subtle bg-subtle grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-sheet p-4 space-y-2.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-3 w-28" />
            </div>
          ))}
        </div>
      ) : (
        <ScanKpiBand
          riskScore={status.risk_score}
          formulaVersion={status.formula_version}
          coveragePct={effectiveCoveragePct}
          completedApplicable={effectiveCompleted}
          plannedApplicable={effectivePlanned}
          findingsTotal={findingsTotal}
          severityBreakdown={severityBreakdown}
          assetsDiscovered={status.assets_discovered ?? 0}
          isTerminal={isTerminal}
          elapsedSeconds={elapsedSeconds}
          durationMs={durationMs}
        />
      )}

      {/* 65% / 35% Enterprise Split */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)] gap-6 items-start">
        <EngineExecutionMatrix
          scanId={scanId}
          engines={engines}
          findingsByEngine={findingsByEngine}
          isTerminal={isTerminal}
        />

        <aside className="space-y-5">
          {/* Top Findings */}
          <div className="rounded-outer border border-subtle bg-sheet overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
              <h2 className="text-[13.5px] font-semibold text-ink-primary tabular-nums">
                Top findings ({findingsTotal})
              </h2>
              <Link
                href={`/dashboard/scan/${scanId}/findings`}
                className="min-h-[24px] inline-flex items-center text-xs font-medium text-accent hover:underline whitespace-nowrap"
              >
                View all ({findingsTotal}) →
              </Link>
            </div>

            <div className="px-4 py-1 divide-y divide-subtle/70">
              {topFindings.map((f) => (
                <Link
                  key={f.id}
                  href={`/dashboard/findings/${f.id}`}
                  className="py-2.5 min-h-[44px] sm:min-h-[38px] flex items-center justify-between gap-2 hover:bg-interactive/40 rounded px-2 -mx-2 transition-colors duration-quick"
                >
                  <span className="text-[13px] text-ink-primary truncate min-w-0 flex-1">
                    {f.title}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <SeverityBadge severity={f.severity} />
                    <VerificationBadge verification={f.verification || "not_tested"} />
                  </div>
                </Link>
              ))}

              {topFindings.length === 0 && (
                <div className="py-4 text-xs text-ink-muted leading-relaxed">
                  {isTerminal ? (
                    <>
                      Zero findings recorded.{" "}
                      <Link
                        href={`/dashboard/scan/${scanId}/coverage`}
                        className="text-accent hover:underline font-medium"
                      >
                        Verify check coverage →
                      </Link>
                    </>
                  ) : (
                    "Scanning active targets — findings appear here as engines finish."
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Activity Timeline */}
          <div className="rounded-outer border border-subtle bg-sheet overflow-hidden">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
              <h2 className="text-[13.5px] font-semibold text-ink-primary">Activity timeline</h2>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {events.length} {events.length === 1 ? "event" : "events"}
              </span>
            </div>

            <div className="px-4 py-3 max-h-72 overflow-y-auto">
              {events.length > 0 ? (
                <ol className="relative pl-4 space-y-3 before:content-[''] before:absolute before:left-[3.5px] before:top-2 before:bottom-2 before:w-px before:bg-subtle">
                  {events.slice(0, 12).map((ev) => (
                    <li key={ev.id} className="relative flex items-start justify-between gap-3 text-xs">
                      <span
                        className={`absolute -left-4 top-1.5 w-2 h-2 rounded-full ring-2 ring-sheet shrink-0 ${eventDotClass(
                          ev.event_type
                        )}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div
                          className="text-ink-primary leading-snug"
                          title={ev.event_type}
                        >
                          {formatTelemetryEventLabel(ev.event_type)}
                        </div>
                        <div className="font-mono text-[10.5px] text-ink-muted truncate mt-0.5">
                          {ev.event_type}
                        </div>
                      </div>
                      <time
                        dateTime={ev.created_at}
                        className="font-mono text-[11px] text-ink-muted shrink-0 tabular-nums whitespace-nowrap pt-0.5"
                      >
                        {formatDateUtc(ev.created_at)}
                      </time>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="py-2 text-xs text-ink-muted">No milestone events recorded yet.</div>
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
