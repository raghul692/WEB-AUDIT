"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  RotateCw,
  Search,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { escapeCsvCell, formatEngineName, normalizeList, pluralize } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { downloadTextSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { MetricStrip, type MetricTileItem } from "@/components/ui/metric-strip";
import { DirectorySkeleton, TableRowsSkeleton } from "@/components/ui/skeleton";

const SlideOverDrawer = dynamic(
  () => import("@/components/ui/slide-over-drawer").then((mod) => mod.SlideOverDrawer),
  { ssr: false }
);
import { Tabs } from "@/components/ui/tabs";
import { computeFindingsMetrics } from "@/features/findings/selectors";
import {
  AppliedFilterChips,
  SortableHeader,
  TableEmptyNotice,
  TablePagination,
  type AppliedFilterChip,
  type SortDirection,
} from "@/components/ui/data-table";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { WorkflowBadge } from "@/components/workflow-badge";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { EvidenceSourceBadge, inferEvidenceSource } from "@/components/evidence-source-badge";
import { CopyEvidenceBlock } from "@/components/copy-evidence-block";

interface FindingItem {
  id: string;
  rule_id: string;
  engine: string;
  category: string;
  severity: string;
  confidence?: string;
  verification: string;
  status: string;
  title: string;
  description?: string;
  recommendation?: string;
  affected_asset: string;
  last_seen_at?: string;
}

interface OccurrenceItem {
  id: string;
  target_url: string;
  evidence_summary: unknown;
}

interface CommentItem {
  id: string;
  comment: string;
}

interface AiAdvisory {
  summary: string;
  impact: string;
  likely_root_cause: string;
  safe_remediation: string;
  verification_steps: string[];
  disclaimer: string;
}

interface FindingDetail extends FindingItem {
  rule_version: string;
  ai_advisory?: AiAdvisory | null;
}

type WorkflowTab = "all" | "needs_triage" | "in_progress" | "resolved" | "risk_fp";
type SortField = "severity" | "title" | "status";

const TRIAGE_STATUSES = new Set(["new", "triaged", "accepted", "reopened"]);
const IN_PROGRESS_STATUSES = new Set(["in_progress", "fixed_pending_verification"]);
const RESOLVED_STATUSES = new Set(["resolved"]);
const RISK_FP_STATUSES = new Set(["accepted_risk", "false_positive"]);

const SEVERITY_ORDER: Readonly<Record<string, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  informational: 4,
};

function matchesWorkflowTab(status: string, tab: WorkflowTab): boolean {
  if (tab === "all") return true;
  if (tab === "needs_triage") return TRIAGE_STATUSES.has(status);
  if (tab === "in_progress") return IN_PROGRESS_STATUSES.has(status);
  if (tab === "risk_fp") return RISK_FP_STATUSES.has(status);
  return RESOLVED_STATUSES.has(status);
}

const PAGE_SIZE = 15;

function FindingsExplorerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scanIdParam = searchParams.get("scan_id") || "";
  const highlightParam = searchParams.get("highlight") || "";
  const resetFiltersParam = searchParams.get("reset_filters") === "1";

  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [search, setSearch] = useState(searchParams.get("q") || "");
  const [workflowTab, setWorkflowTab] = useState<WorkflowTab>(
    (searchParams.get("tab") as WorkflowTab) || "all"
  );
  const [severityFilter, setSeverityFilter] = useState(searchParams.get("severity") || "");
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get("category") || "");
  const [verificationFilter, setVerificationFilter] = useState(searchParams.get("verification") || "");
  const [confidenceFilter, setConfidenceFilter] = useState(searchParams.get("confidence") || "");
  const [sortField, setSortField] = useState<SortField>("severity");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [detail, setDetail] = useState<FindingDetail | null>(null);
  const [occurrences, setOccurrences] = useState<OccurrenceItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState("");
  const [drawerMsg, setDrawerMsg] = useState("");
  const [drawerError, setDrawerError] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  // §24.4 AI Advisory state
  const [advisoryCollapsed, setAdvisoryCollapsed] = useState(false);
  const [advisoryCopied, setAdvisoryCopied] = useState(false);
  const [advisoryError, setAdvisoryError] = useState("");
  const [advisoryFeedback, setAdvisoryFeedback] = useState<"helpful" | "not_helpful" | null>(null);

  const loadFindings = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    const params = new URLSearchParams();
    if (scanIdParam) params.set("scan_id", scanIdParam);
    if (severityFilter) params.set("severity", severityFilter);
    try {
      const data = await apiJson<unknown>(`/api/v1/findings?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setFindings(normalizeList<FindingItem>(data));
        setSyncedAt(new Date().toISOString());
        setHasLoadedOnce(true);
        setError("");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Failed to load findings");
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [scanIdParam, severityFilter]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (resetFiltersParam) {
      setSearch("");
      setWorkflowTab("all");
      setSeverityFilter("");
    }
  }, [resetFiltersParam, highlightParam]);

  useEffect(() => {
    loadFindings();
  }, [loadFindings]);

  const openDrawer = useCallback(async (findingId: string) => {
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerMsg("");
    setDrawerError("");
    setAdvisoryError("");
    setAdvisoryFeedback(null);
    setAdvisoryCollapsed(false);
    try {
      const [f, occ, comm] = await Promise.all([
        apiJson<FindingDetail>(`/api/v1/findings/${findingId}`),
        apiJson<unknown>(`/api/v1/findings/${findingId}/occurrences`),
        apiJson<unknown>(`/api/v1/findings/${findingId}/comments`),
      ]);
      setDetail(f);
      setOccurrences(normalizeList<OccurrenceItem>(occ));
      setComments(normalizeList<CommentItem>(comm));
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : "Failed to load finding details");
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!highlightParam || loading) return;
    const rowEl = rowRefs.current[highlightParam];
    if (rowEl && typeof rowEl.scrollIntoView === "function") {
      rowEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    openDrawer(highlightParam);
  }, [highlightParam, loading, openDrawer]);

  async function handleGenerateAdvisory() {
    if (!detail) return;
    setBusyAction(true);
    setAdvisoryError("");
    setDrawerMsg("");
    try {
      const adv = await apiJson<AiAdvisory>("/api/v1/remediation/analyze", {
        method: "POST",
        body: JSON.stringify({ finding_id: detail.id }),
      });
      setDetail({ ...detail, ai_advisory: adv });
      setAdvisoryCollapsed(false);
      setAdvisoryFeedback(null);
      setDrawerMsg("Advisory remediation generated (does not change deterministic verification).");
    } catch (err) {
      setAdvisoryError(
        err instanceof Error
          ? `${err.message} Retry when the analysis service responds.`
          : "AI advisory timed out or failed. Please retry."
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCopyAdvisory() {
    if (!detail?.ai_advisory) return;
    const steps = (detail.ai_advisory.verification_steps || []).map((s, idx) => `${idx + 1}. ${s}`).join("\n");
    const text = [detail.ai_advisory.safe_remediation, steps].filter(Boolean).join("\n\n");
    const res = await copyTextSafe(text);
    setAdvisoryCopied(res.ok);
    if (!res.ok) setAdvisoryError(res.message);
    setTimeout(() => setAdvisoryCopied(false), 1800);
  }

  async function handleWorkflowPatch(newStatus: string) {
    if (!detail) return;
    setBusyAction(true);
    setDrawerError("");
    setDrawerMsg("");
    try {
      await apiJson(`/api/v1/findings/${detail.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: newStatus,
          rationale: `Operator updated workflow to ${newStatus} from Findings Explorer.`,
        }),
      });
      setDrawerMsg(`Updated workflow status to ${newStatus.replace(/_/g, " ")}.`);
      await openDrawer(detail.id);
      await loadFindings();
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : "Failed to update workflow status");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRequestRetest() {
    if (!detail) return;
    setBusyAction(true);
    setDrawerError("");
    try {
      const res = await apiJson<{ retest_scan_id: string }>(`/api/v1/findings/${detail.id}/retests`, {
        method: "POST",
      });
      setDrawerOpen(false);
      router.push(`/dashboard/scan/${res.retest_scan_id}`);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : "Retest dispatch failed");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !commentText.trim()) return;
    setBusyAction(true);
    setDrawerError("");
    setDrawerMsg("");
    try {
      await apiJson(`/api/v1/findings/${detail.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ comment: commentText.trim() }),
      });
      setCommentText("");
      setDrawerMsg("Triage note recorded.");
      await openDrawer(detail.id);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : "Failed to save triage note");
    } finally {
      setBusyAction(false);
    }
  }

  const facetFiltered = findings.filter((f) => {
    if (categoryFilter && (f.category || "").toLowerCase() !== categoryFilter.toLowerCase()) return false;
    if (verificationFilter && f.verification !== verificationFilter) return false;
    if (confidenceFilter && (f.confidence || "medium") !== confidenceFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      f.title.toLowerCase().includes(q) ||
      f.rule_id.toLowerCase().includes(q) ||
      f.affected_asset.toLowerCase().includes(q)
    );
  });

  const needsTriageCount = facetFiltered.filter((f) => TRIAGE_STATUSES.has(f.status)).length;
  const inProgressCount = facetFiltered.filter((f) => IN_PROGRESS_STATUSES.has(f.status)).length;
  const resolvedCount = facetFiltered.filter((f) => RESOLVED_STATUSES.has(f.status)).length;
  const riskFpCount = facetFiltered.filter((f) => RISK_FP_STATUSES.has(f.status)).length;

  const filteredUnsorted = facetFiltered.filter((f) => matchesWorkflowTab(f.status, workflowTab));
  const filtered = [...filteredUnsorted].sort((a, b) => {
    const factor = sortDir === "asc" ? 1 : -1;
    if (sortField === "severity") {
      return ((SEVERITY_ORDER[a.severity] ?? 5) - (SEVERITY_ORDER[b.severity] ?? 5)) * factor;
    }
    if (sortField === "status") {
      return a.status.localeCompare(b.status) * factor;
    }
    return a.title.localeCompare(b.title) * factor;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const uniqueCategories = Array.from(
    new Set(findings.map((f) => f.category).filter(Boolean))
  ).sort();

  const hasActiveFilters = Boolean(
    search || severityFilter || categoryFilter || verificationFilter || confidenceFilter || workflowTab !== "all"
  );

  function resetAllFilters() {
    setSearch("");
    setWorkflowTab("all");
    setSeverityFilter("");
    setCategoryFilter("");
    setVerificationFilter("");
    setConfidenceFilter("");
    setPage(1);
  }

  function toggleSort(nextField: SortField) {
    if (sortField === nextField) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(nextField);
      setSortDir("asc");
    }
    setPage(1);
  }

  const filterChips: AppliedFilterChip[] = [
    ...(search ? [{ key: "q", label: `Search: ${search}`, onRemove: () => { setSearch(""); setPage(1); } }] : []),
    ...(severityFilter ? [{ key: "sev", label: `Severity: ${severityFilter}`, onRemove: () => { setSeverityFilter(""); setPage(1); } }] : []),
    ...(categoryFilter ? [{ key: "cat", label: `Category: ${categoryFilter}`, onRemove: () => { setCategoryFilter(""); setPage(1); } }] : []),
    ...(verificationFilter ? [{ key: "ver", label: `Verification: ${verificationFilter.replace(/_/g, " ")}`, onRemove: () => { setVerificationFilter(""); setPage(1); } }] : []),
    ...(confidenceFilter ? [{ key: "conf", label: `Confidence: ${confidenceFilter}`, onRemove: () => { setConfidenceFilter(""); setPage(1); } }] : []),
  ];

  const backQuery = new URLSearchParams();
  if (scanIdParam) backQuery.set("scan_id", scanIdParam);
  if (search) backQuery.set("q", search);
  if (workflowTab !== "all") backQuery.set("tab", workflowTab);
  if (severityFilter) backQuery.set("severity", severityFilter);
  if (categoryFilter) backQuery.set("category", categoryFilter);
  if (verificationFilter) backQuery.set("verification", verificationFilter);
  if (confidenceFilter) backQuery.set("confidence", confidenceFilter);
  const backQueryStr = backQuery.toString();

  function exportCsv() {
    const csv = [
      ["rule_id", "severity", "verification", "status", "title", "affected_asset"]
        .map(escapeCsvCell)
        .join(","),
      ...filtered.map((f) =>
        [f.rule_id, f.severity, f.verification, f.status, f.title, f.affected_asset]
          .map(escapeCsvCell)
          .join(",")
      ),
    ].join("\n");
    downloadTextSafe(csv, "findings-export.csv", "text/csv;charset=utf-8;");
  }

  const tabOptions = [
    { value: "all" as const, label: "All", badge: facetFiltered.length },
    { value: "needs_triage" as const, label: "Needs triage", badge: needsTriageCount },
    { value: "in_progress" as const, label: "In progress", badge: inProgressCount },
    { value: "resolved" as const, label: "Resolved", badge: resolvedCount },
    { value: "risk_fp" as const, label: "Risk accepted / FP", badge: riskFpCount },
  ];

  const metrics = useMemo(() => computeFindingsMetrics(findings), [findings]);
  const metricItems: MetricTileItem[] = useMemo(
    () => [
      {
        label: "Critical + High",
        value: metrics.criticalHigh,
        hint: `of ${metrics.total} total observations`,
        tone: metrics.criticalHigh > 0 ? "critical" : "verified",
        icon: <ShieldAlert className="w-4 h-4" aria-hidden="true" />,
      },
      {
        label: "Verified Proof",
        value: metrics.confirmed,
        hint: `${metrics.total > 0 ? Math.round((metrics.confirmed / metrics.total) * 100) : 0}% deterministically confirmed`,
        tone: "verified",
        icon: <CheckCircle2 className="w-4 h-4" aria-hidden="true" />,
      },
      {
        label: "Awaiting Triage",
        value: metrics.needsTriage,
        hint: "new, triaged, or reopened",
        tone: metrics.needsTriage > 0 ? "accent" : "neutral",
        icon: <ClipboardList className="w-4 h-4" aria-hidden="true" />,
      },
      {
        label: "Muted / Risk",
        value: metrics.suppressed,
        hint: "accepted risk or false positive",
        tone: "neutral",
        icon: <EyeOff className="w-4 h-4" aria-hidden="true" />,
      },
    ],
    [metrics]
  );

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Findings"
        badge={scanIdParam ? `Scan ${scanIdParam.slice(0, 8)}` : undefined}
        subtitle={`${pluralize(findings.length, "observation")} ${
          scanIdParam ? `for scan ${scanIdParam.slice(0, 8)}` : "across workspace"
        }. Select any row to inspect sanitized evidence.`}
        syncedAt={syncedAt ?? undefined}
        refreshing={loading && hasLoadedOnce}
        onRefresh={loadFindings}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            <Link
              href="/dashboard/scan-setup"
              className="h-8 min-h-[44px] sm:min-h-[32px] px-3 rounded-md bg-action text-action-ink text-xs font-semibold hover:bg-action-hover inline-flex items-center transition-colors duration-quick"
            >
              New scan
            </Link>
          </>
        }
      />

      {!loading && findings.length > 0 && (
        <>
          <MetricStrip items={metricItems} ariaLabel="Findings posture metrics" columns={4} />

          <section
            aria-label="Severity and verification breakdown"
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
          >
            <div className="rounded-inner border border-subtle bg-sheet p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                  Severity distribution
                </h2>
                <span className="text-xs font-mono text-ink-muted tabular-nums">
                  {metrics.total} total
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-code overflow-hidden flex gap-0.5">
                {metrics.severitySegments.map(
                  (seg) =>
                    seg.count > 0 && (
                      <div
                        key={seg.key}
                        style={{ width: `${Math.max(seg.pct, 4)}%` }}
                        className={`${seg.barClass} h-full transition-all duration-standard`}
                        title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
                      />
                    )
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                {metrics.severitySegments.map((seg) => (
                  <span key={seg.key} className="inline-flex items-center gap-1.5 text-ink-secondary tabular-nums">
                    <span className={`w-2 h-2 rounded-full ${seg.dotClass}`} aria-hidden="true" />
                    <span>{seg.label}</span>
                    <span className="font-mono text-ink-primary font-semibold">{seg.count}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-inner border border-subtle bg-sheet p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                  Verification honesty
                </h2>
                <span className="text-xs font-mono text-status-verified-fg tabular-nums">
                  {metrics.confirmed} confirmed
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-code overflow-hidden flex gap-0.5">
                {metrics.verificationSegments.map(
                  (seg) =>
                    seg.count > 0 && (
                      <div
                        key={seg.key}
                        style={{ width: `${Math.max(seg.pct, 4)}%` }}
                        className={`${seg.barClass} h-full transition-all duration-standard`}
                        title={`${seg.label}: ${seg.count} (${seg.pct}%)`}
                      />
                    )
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                {metrics.verificationSegments.map((seg) => (
                  <span key={seg.key} className="inline-flex items-center gap-1.5 text-ink-secondary tabular-nums">
                    <span className={`w-2 h-2 rounded-full ${seg.dotClass}`} aria-hidden="true" />
                    <span>{seg.label}</span>
                    <span className="font-mono text-ink-primary font-semibold">{seg.count}</span>
                  </span>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      <div className="glass-instrument rounded-inner p-3.5 space-y-3 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0 max-w-full">
          <div className="relative w-full sm:w-64 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search rule ID, route, title..."
              aria-label="Search findings"
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] pl-8 pr-3 rounded-md bg-canvas border border-strong text-[16px] md:text-xs text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
            />
          </div>

          <Tabs
            ariaLabel="Filter findings by workflow stage"
            idPrefix="findings-wf"
            options={tabOptions}
            value={workflowTab}
            onChange={(next) => {
              setWorkflowTab(next);
              setPage(1);
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-md bg-canvas border border-strong text-[16px] md:text-xs text-ink-primary focus:outline-none focus:border-focus"
          >
            <option value="">All severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
            <option value="informational">Informational</option>
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-md bg-canvas border border-strong text-[16px] md:text-xs text-ink-primary focus:outline-none focus:border-focus"
          >
            <option value="">All categories</option>
            {uniqueCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            aria-label="Filter by verification"
            value={verificationFilter}
            onChange={(e) => {
              setVerificationFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-md bg-canvas border border-strong text-[16px] md:text-xs text-ink-primary focus:outline-none focus:border-focus"
          >
            <option value="">All verifications</option>
            <option value="confirmed">Confirmed</option>
            <option value="likely">Likely</option>
            <option value="potential">Potential</option>
            <option value="not_reproducible">Not reproducible</option>
            <option value="not_tested">Not tested</option>
            <option value="not_applicable">N/A</option>
          </select>

          <select
            aria-label="Filter by confidence"
            value={confidenceFilter}
            onChange={(e) => {
              setConfidenceFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-md bg-canvas border border-strong text-[16px] md:text-xs text-ink-primary focus:outline-none focus:border-focus"
          >
            <option value="">All confidence</option>
            <option value="high">High confidence</option>
            <option value="medium">Medium confidence</option>
            <option value="low">Low confidence</option>
          </select>
        </div>

        <AppliedFilterChips chips={filterChips} onClearAll={resetAllFilters} />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadFindings}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !hasLoadedOnce ? (
        <DirectorySkeleton />
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-subtle bg-sheet">
          {findings.length === 0 && !hasActiveFilters ? (
            scanIdParam ? (
              <TableEmptyNotice
                kind="no_findings_check_coverage"
                entityLabel="findings"
                coverageHref={`/dashboard/scan/${scanIdParam}/coverage`}
              />
            ) : (
              <div className="px-6 py-10 text-center space-y-2.5">
                <p className="text-sm font-semibold text-ink-primary">No findings yet</p>
                <p className="text-xs text-ink-muted max-w-md mx-auto">
                  Launch a bounded scan against a target URL to inspect security headers, TLS, accessibility, and web vitals.
                </p>
                <Link
                  href="/dashboard/scan-setup"
                  className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-xs font-semibold hover:bg-action-hover transition-colors duration-quick"
                >
                  Start a scan
                </Link>
              </div>
            )
          ) : (
            <TableEmptyNotice
              kind="no_filter_match"
              entityLabel="findings"
              onResetFilters={resetAllFilters}
            />
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs text-ink-muted sm:hidden">
            Swipe table horizontally to see verification &amp; status
          </p>
          <div className="rounded-lg border border-subtle bg-sheet overflow-x-auto">
            <table role="grid" className="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                  <SortableHeader
                    label="Severity"
                    active={sortField === "severity"}
                    direction={sortDir}
                    onSort={() => toggleSort("severity")}
                    className="py-2.5 px-4"
                  />
                  <SortableHeader
                    label="Issue & affected route"
                    active={sortField === "title"}
                    direction={sortDir}
                    onSort={() => toggleSort("title")}
                    className="py-2.5 px-4"
                  />
                  <th className="py-2.5 px-4">Source</th>
                  <th className="py-2.5 px-4">Verification</th>
                  <SortableHeader
                    label="Workflow"
                    active={sortField === "status"}
                    direction={sortDir}
                    onSort={() => toggleSort("status")}
                    className="py-2.5 px-4"
                  />
                  <th className="py-2.5 px-4 text-right">Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {pageItems.map((f) => {
                  const isSelected = (detail?.id === f.id && drawerOpen) || highlightParam === f.id;
                  return (
                    <tr
                      key={f.id}
                      ref={(el) => {
                        rowRefs.current[f.id] = el;
                      }}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-interactive/50"
                      }`}
                    >
                      <td className="py-3 px-4">
                        <SeverityBadge severity={f.severity} />
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => openDrawer(f.id)}
                          className="min-h-[36px] py-1 w-full text-left block hover:text-accent transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
                        >
                          <div className="font-medium text-ink-primary">{f.title}</div>
                          <div className="font-mono text-xs text-ink-muted mt-0.5 truncate max-w-md">
                            {f.rule_id} · {f.affected_asset}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <EvidenceSourceBadge source={inferEvidenceSource(f)} compact />
                      </td>
                      <td className="py-3 px-4">
                        <VerificationBadge verification={f.verification} />
                      </td>
                      <td className="py-3 px-4">
                        <WorkflowBadge status={f.status} />
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-secondary text-right whitespace-nowrap">
                        {formatEngineName(f.engine)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TablePagination
              page={safePage}
              pageSize={PAGE_SIZE}
              totalItems={filtered.length}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={detail?.title || "Loading observation..."}
        subtitle={detail ? `${detail.rule_id} · ${detail.affected_asset}` : undefined}
        footer={
          detail && (
            <>
              <Link
                href={`/dashboard/findings/${detail.id}${backQueryStr ? `?return_filters=${encodeURIComponent(backQueryStr)}` : ""}`}
                className="min-h-[44px] sm:min-h-[28px] text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
              >
                Full detail page
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" loading={busyAction} onClick={() => handleWorkflowPatch("in_progress")}>
                  Mark In Progress
                </Button>
                <Button size="sm" loading={busyAction} onClick={handleRequestRetest}>
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Request Retest
                </Button>
              </div>
            </>
          )
        }
      >
        {drawerLoading ? (
          <TableRowsSkeleton rows={3} />
        ) : !detail ? (
          drawerError && (
            <div
              role="alert"
              className="rounded-md bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
            >
              {drawerError}
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={detail.severity} />
              <VerificationBadge verification={detail.verification} />
              <WorkflowBadge status={detail.status} />
              {detail.confidence && <ConfidenceBadge confidence={detail.confidence} />}
            </div>

            {drawerError && (
              <div
                role="alert"
                className="rounded-md bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
              >
                {drawerError}
              </div>
            )}

            {drawerMsg && (
              <div
                role="status"
                className="rounded-md bg-status-verified-bg border border-status-verified-border px-3 py-2 text-xs text-status-verified-fg"
              >
                {drawerMsg}
              </div>
            )}

            <p className="text-sm text-ink-secondary leading-relaxed">{detail.description}</p>

            {occurrences.map((occ) => (
              <CopyEvidenceBlock key={occ.id} label={occ.target_url || "Evidence"} data={occ.evidence_summary} />
            ))}

            <div className="rounded-lg bg-rail border border-subtle p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink-primary inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                    AI Advisory · Verify before applying
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {detail.ai_advisory && (
                    <>
                      <button
                        type="button"
                        onClick={handleCopyAdvisory}
                        className="min-h-[44px] sm:min-h-[28px] px-2 rounded border border-strong text-xs text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center gap-1 transition-colors duration-quick"
                      >
                        {advisoryCopied ? (
                          <Check className="w-3 h-3 text-status-verified-fg" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        {advisoryCopied ? "Copied" : "Copy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdvisoryCollapsed((prev) => !prev)}
                        aria-expanded={!advisoryCollapsed}
                        aria-label={advisoryCollapsed ? "Expand AI advisory" : "Collapse AI advisory"}
                        className="min-h-[44px] sm:min-h-[28px] px-2 rounded border border-strong text-xs text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center gap-1 transition-colors duration-quick"
                      >
                        {advisoryCollapsed ? (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {advisoryCollapsed ? "Show" : "Hide"}
                      </button>
                    </>
                  )}
                  <Button size="sm" variant="outline" loading={busyAction} onClick={handleGenerateAdvisory}>
                    {detail.ai_advisory ? "Refresh" : "Analyze"}
                  </Button>
                </div>
              </div>

              {advisoryError && (
                <div
                  role="alert"
                  className="rounded-md bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{advisoryError}</span>
                  <button
                    type="button"
                    onClick={handleGenerateAdvisory}
                    className="min-h-[44px] sm:min-h-[26px] px-2 rounded border border-status-critical-border font-medium hover:bg-status-critical-border/30"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!advisoryCollapsed && detail.ai_advisory ? (
                <div className="space-y-2.5 text-xs text-ink-secondary">
                  <p className="text-ink-primary leading-relaxed">{detail.ai_advisory.safe_remediation}</p>
                  {detail.ai_advisory.disclaimer && (
                    <div className="text-status-medium-fg">{detail.ai_advisory.disclaimer}</div>
                  )}
                  <div className="rounded bg-canvas border border-subtle px-2.5 py-2 text-xs text-ink-muted">
                    Untrusted target HTML, headers, and scripts may contain prompt-injection text. Verify every recommendation before applying.
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-ink-muted">Helpful?</span>
                      <button
                        type="button"
                        aria-pressed={advisoryFeedback === "helpful"}
                        onClick={() => setAdvisoryFeedback("helpful")}
                        className={`min-h-[44px] sm:min-h-[26px] px-2 rounded border inline-flex items-center gap-1 transition-colors duration-quick ${
                          advisoryFeedback === "helpful"
                            ? "border-status-verified-border bg-status-verified-bg text-status-verified-fg"
                            : "border-strong text-ink-secondary hover:bg-interactive"
                        }`}
                      >
                        <ThumbsUp className="w-3 h-3" aria-hidden="true" />
                        Yes
                      </button>
                      <button
                        type="button"
                        aria-pressed={advisoryFeedback === "not_helpful"}
                        onClick={() => setAdvisoryFeedback("not_helpful")}
                        className={`min-h-[44px] sm:min-h-[26px] px-2 rounded border inline-flex items-center gap-1 transition-colors duration-quick ${
                          advisoryFeedback === "not_helpful"
                            ? "border-status-medium-border bg-status-medium-bg text-status-medium-fg"
                            : "border-strong text-ink-secondary hover:bg-interactive"
                        }`}
                      >
                        <ThumbsDown className="w-3 h-3" aria-hidden="true" />
                        No
                      </button>
                    </div>
                    {advisoryFeedback && (
                      <span className="text-ink-muted">Feedback noted locally for this session.</span>
                    )}
                  </div>
                </div>
              ) : (
                !detail.ai_advisory && (
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Generate advisory remediation guidance (never alters deterministic verification or resolves findings). Target HTML is treated as untrusted input.
                  </p>
                )
              )}
            </div>

            <form onSubmit={handleAddComment} className="flex gap-2">
              <input
                type="text"
                aria-label="Operator triage note"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add operator triage note..."
                className="flex-1 h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-md bg-canvas border border-strong text-[16px] md:text-xs text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
              />
              <Button type="submit" size="sm" variant="outline" loading={busyAction}>
                Post
              </Button>
            </form>

            {comments.length > 0 && (
              <div className="space-y-1.5">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-md bg-canvas border border-subtle px-3 py-2 text-xs text-ink-secondary"
                  >
                    {c.comment}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

export default function FindingsPage() {
  return (
    <Suspense fallback={<DirectorySkeleton />}>
      <FindingsExplorerContent />
    </Suspense>
  );
}
