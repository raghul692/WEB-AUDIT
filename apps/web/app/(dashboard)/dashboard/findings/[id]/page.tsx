"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
import { formatDateUtc, formatEngineName, normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import {
  canSelectResolvedDirectly,
  WORKFLOW_STATUS_OPTIONS,
} from "@/lib/finding-governance";
import type {
  ActiveGovernanceModal,
  WorkspaceMemberOption,
} from "@/components/finding-governance-modals";

const FindingGovernanceModals = dynamic(
  () =>
    import("@/components/finding-governance-modals").then(
      (mod) => mod.FindingGovernanceModals
    ),
  { ssr: false }
);
import { EvidenceSourceBadge, inferEvidenceSource } from "@/components/evidence-source-badge";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { WorkflowBadge } from "@/components/workflow-badge";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { CopyEvidenceBlock } from "@/components/copy-evidence-block";
import { PageHeader } from "@/components/ui/page-header";
import { DossierSkeleton } from "@/components/ui/skeleton";

interface AiAdvisoryPayload {
  summary?: string;
  impact?: string;
  likely_root_cause?: string;
  safe_remediation: string;
  verification_steps?: string[];
  disclaimer: string;
}

interface FindingDetailRecord {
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
  assignee_user_id?: string | null;
  due_at?: string | null;
  accepted_risk_expires_at?: string | null;
  ai_advisory?: AiAdvisoryPayload | null;
}

interface OccurrenceRecord {
  id: string;
  scan_run_id?: string;
  target_url: string;
  location?: string | null;
  engine_version?: string;
  verification?: string;
  snapshot_at?: string;
  evidence_summary: unknown;
}

interface HistoryRecord {
  id: string;
  old_status: string;
  new_status: string;
  old_severity?: string | null;
  new_severity?: string | null;
  changed_at: string;
  rationale?: string;
}

interface CommentRecord {
  id: string;
  comment: string;
  created_at?: string;
}

type FindingContextTab = "summary" | "evidence" | "occurrences" | "retest" | "activity";

function FindingDetailRetestContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isProvided } = useAuthUser();
  const findingId = params.id;
  const returnFilters = searchParams.get("return_filters") || "";
  const backFindingsHref = returnFilters
    ? `/dashboard/findings?${returnFilters}`
    : "/dashboard/findings";

  const [finding, setFinding] = useState<FindingDetailRecord | null>(null);
  const [occurrences, setOccurrences] = useState<OccurrenceRecord[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [members, setMembers] = useState<WorkspaceMemberOption[]>([]);
  const [membersWarning, setMembersWarning] = useState("");
  const [activeTab, setActiveTab] = useState<FindingContextTab>("summary");
  const [activeModal, setActiveModal] = useState<ActiveGovernanceModal>(null);
  const [commentText, setCommentText] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // §24.4 AI Advisory state
  const [advisoryCollapsed, setAdvisoryCollapsed] = useState(false);
  const [advisoryCopied, setAdvisoryCopied] = useState(false);
  const [advisoryDismissed, setAdvisoryDismissed] = useState(false);
  const [advisoryDismissReason, setAdvisoryDismissReason] = useState("");
  const [showDismissBox, setShowDismissBox] = useState(false);
  const [advisoryError, setAdvisoryError] = useState("");
  const [advisoryFeedback, setAdvisoryFeedback] = useState<"helpful" | "not_helpful" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [fRes, occRes, histRes, commRes] = await Promise.allSettled([
        apiJson<FindingDetailRecord>(`/api/v1/findings/${findingId}`),
        apiJson<unknown>(`/api/v1/findings/${findingId}/occurrences`),
        apiJson<unknown>(`/api/v1/findings/${findingId}/history`),
        apiJson<unknown>(`/api/v1/findings/${findingId}/comments`),
      ]);

      if (fRes.status === "fulfilled") {
        setFinding(fRes.value);
        setSyncedAt(new Date().toISOString());
        setError("");
      } else {
        const reason = fRes.reason;
        setError(reason instanceof Error ? reason.message : "Failed to load finding");
      }
      if (occRes.status === "fulfilled") {
        try { setOccurrences(normalizeList<OccurrenceRecord>(occRes.value)); } catch { setOccurrences([]); }
      }
      if (histRes.status === "fulfilled") {
        try { setHistory(normalizeList<HistoryRecord>(histRes.value)); } catch { setHistory([]); }
      }
      if (commRes.status === "fulfilled") {
        try { setComments(normalizeList<CommentRecord>(commRes.value)); } catch { setComments([]); }
      }
    } finally {
      setRefreshing(false);
    }
  }, [findingId]);

  useEffect(() => {
    void loadAll();
    const resolveWorkspaceId =
      isProvided && user?.workspace_id
        ? Promise.resolve(user.workspace_id)
        : apiJson<{ workspace_id?: string }>("/api/v1/auth/me").then((me) => me.workspace_id);

    resolveWorkspaceId
      .then((workspaceId) => {
        if (!workspaceId) return [];
        return apiJson<unknown>(`/api/v1/workspaces/${workspaceId}/members`);
      })
      .then((payload) => {
        setMembers(Array.isArray(payload) ? payload : normalizeList<WorkspaceMemberOption>(payload));
        setMembersWarning("");
      })
      .catch((err) => {
        setMembers([]);
        setMembersWarning(
          err instanceof Error
            ? `Member list unavailable for assignee picker: ${err.message}`
            : "Member list unavailable for assignee picker."
        );
      });
  }, [isProvided, loadAll, user?.workspace_id]);

  async function submitGovernancePatch(
    payload: Record<string, unknown>,
    successMessage: string
  ) {
    setBusy(true);
    setError("");
    setStatusNote("");
    try {
      await apiJson(`/api/v1/findings/${findingId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setStatusNote(successMessage);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update finding governance");
    } finally {
      setBusy(false);
    }
  }

  async function handleAnalyze() {
    setBusy(true);
    setAdvisoryError("");
    setStatusNote("");
    try {
      const adv = await apiJson<AiAdvisoryPayload>("/api/v1/remediation/analyze", {
        method: "POST",
        body: JSON.stringify({ finding_id: findingId }),
      });
      setFinding((prev) => (prev ? { ...prev, ai_advisory: adv } : prev));
      setAdvisoryCollapsed(false);
      setAdvisoryFeedback(null);
      setStatusNote("AI remediation advisory generated (advisory only).");
    } catch (err) {
      setAdvisoryError(
        err instanceof Error
          ? `${err.message} Retry when the analysis service responds.`
          : "AI analysis timed out or failed. Please retry."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyAdvisory() {
    if (!finding?.ai_advisory) return;
    const steps = (finding.ai_advisory.verification_steps || [])
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join("\n");
    const text = [finding.ai_advisory.safe_remediation, steps].filter(Boolean).join("\n\n");
    const res = await copyTextSafe(text);
    setAdvisoryCopied(res.ok);
    if (!res.ok) setAdvisoryError(res.message);
    setTimeout(() => setAdvisoryCopied(false), 1800);
  }

  function handleWorkflowDropdownChange(nextStatus: string) {
    if (nextStatus === "accepted_risk") {
      setActiveModal("risk_acceptance");
      return;
    }
    if (nextStatus === "false_positive") {
      setActiveModal("false_positive");
      return;
    }
    if (nextStatus === "resolved" && !resolvedDirectlyAllowed) {
      setActiveModal("manual_resolution");
      return;
    }
    submitGovernancePatch(
      { status: nextStatus, rationale: `Workflow transitioned to ${nextStatus}` },
      `Workflow updated to ${nextStatus.replace(/_/g, " ")}.`
    );
  }

  async function handleRetest() {
    setBusy(true);
    setError("");
    try {
      const res = await apiJson<{ retest_scan_id: string }>(`/api/v1/findings/${findingId}/retests`, {
        method: "POST",
      });
      router.push(`/dashboard/scan/${res.retest_scan_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to launch compatible retest");
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setBusy(true);
    setError("");
    try {
      await apiJson(`/api/v1/findings/${findingId}/comments`, {
        method: "POST",
        body: JSON.stringify({ comment: commentText.trim() }),
      });
      setCommentText("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post comment");
    } finally {
      setBusy(false);
    }
  }

  if (!finding && !error) {
    return <DossierSkeleton />;
  }

  if (!finding) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/findings"
          className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary"
        >
          ← Findings
        </Link>
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadAll}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const resolvedDirectlyAllowed = canSelectResolvedDirectly(finding.verification, history);

  const contextTabOptions = [
    { value: "summary" as const, label: "Summary" },
    { value: "evidence" as const, label: "Evidence", badge: occurrences.length },
    { value: "occurrences" as const, label: "Occurrences", badge: occurrences.length },
    { value: "retest" as const, label: "Retest" },
    { value: "activity" as const, label: "Activity", badge: history.length + comments.length },
  ];

  const evidenceSource = inferEvidenceSource({ engine: finding.engine, category: finding.category });

  return (
    <div className="space-y-6">
      <PageHeader
        backHref={backFindingsHref}
        backLabel="Findings"
        title={finding.title}
        badge={finding.rule_id}
        subtitle={finding.affected_asset}
        syncedAt={syncedAt ?? undefined}
        refreshing={refreshing}
        onRefresh={loadAll}
        actions={
          <Button loading={busy} onClick={handleRetest}>
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Request retest</span>
          </Button>
        }
      />

      <div className="glass-instrument rounded-inner p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={finding.severity} />
          <VerificationBadge verification={finding.verification} />
          <ConfidenceBadge confidence={finding.confidence || "medium"} />
          <WorkflowBadge status={finding.status} />
          <EvidenceSourceBadge source={evidenceSource} />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Workflow status"
            value={finding.status}
            disabled={busy}
            onChange={(e) => handleWorkflowDropdownChange(e.target.value)}
            className="h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-md bg-canvas border border-strong text-xs text-ink-primary focus:outline-none focus:border-focus"
          >
            {WORKFLOW_STATUS_OPTIONS.map((opt) => (
              <option
                key={opt.value}
                value={opt.value}
                disabled={opt.value === "resolved" && !resolvedDirectlyAllowed}
              >
                {opt.value === "resolved" && !resolvedDirectlyAllowed
                  ? "Resolved (Requires verified retest)"
                  : opt.label}
              </option>
            ))}
          </select>

          <Button size="sm" variant="outline" onClick={() => setActiveModal("severity")}>
            Override severity
          </Button>
          <Button size="sm" variant="outline" onClick={() => setActiveModal("manual_resolution")}>
            Assign / Manual resolve
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg"
        >
          {error}
        </div>
      )}
      {statusNote && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {statusNote}
        </div>
      )}

      {membersWarning && (
        <div role="status" className="rounded-md bg-elevated border border-subtle px-3.5 py-2 text-xs text-status-medium-fg">
          {membersWarning}
        </div>
      )}

      <Tabs
        ariaLabel="Finding context sections"
        idPrefix="finding-ctx"
        options={contextTabOptions}
        value={activeTab}
        onChange={setActiveTab}
        variant="underline"
      />

      {activeTab === "summary" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-lg bg-sheet border border-subtle p-5 space-y-3">
              <h2 className="text-base font-semibold text-ink-primary">Root cause &amp; technical detail</h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                {finding.description || "No extended description attached to this finding."}
              </p>
              {finding.recommendation && (
                <div className="rounded-md bg-code border border-subtle p-3.5 text-xs font-mono text-ink-primary leading-relaxed whitespace-pre-wrap break-words">
                  {finding.recommendation}
                </div>
              )}
            </section>

            <section className="rounded-lg bg-sheet border border-subtle p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink-secondary">
                Governance actions require explicit written rationale logged to the immutable audit trail.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setActiveModal("risk_acceptance")}>
                  Accept risk
                </Button>
                <Button size="sm" variant="outline" onClick={() => setActiveModal("false_positive")}>
                  Dispute false positive
                </Button>
              </div>
            </section>
          </div>

          <aside className="lg:col-span-5 rounded-lg bg-elevated border border-subtle p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink-primary inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                AI Advisory · Verify before applying
              </h2>
              <div className="flex items-center gap-1.5">
                {finding.ai_advisory && (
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
                <Button size="sm" variant="outline" loading={busy} onClick={handleAnalyze}>
                  {finding.ai_advisory ? "Refresh" : "Analyze"}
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
                  onClick={handleAnalyze}
                  className="min-h-[44px] sm:min-h-[26px] px-2 rounded border border-status-critical-border font-medium hover:bg-status-critical-border/30"
                >
                  Retry
                </button>
              </div>
            )}

            {!advisoryCollapsed && finding.ai_advisory ? (
              <div className="space-y-3 text-xs">
                <p className="text-ink-primary leading-relaxed">{finding.ai_advisory.safe_remediation}</p>
                {(finding.ai_advisory.verification_steps || []).length > 0 && (
                  <ul className="list-disc pl-4 text-ink-secondary space-y-1">
                    {(finding.ai_advisory.verification_steps || []).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                )}
                {finding.ai_advisory.disclaimer && (
                  <p className="text-status-medium-fg">{finding.ai_advisory.disclaimer}</p>
                )}
                <div className="rounded bg-canvas border border-subtle px-2.5 py-2 text-ink-muted">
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
                    <span className="text-ink-muted">Feedback noted locally.</span>
                  )}
                </div>
                <div className="pt-2 border-t border-subtle space-y-2">
                  {advisoryDismissed ? (
                    <p className="text-ink-muted">
                      Advisory dismissed in this session: <span className="text-ink-secondary">{advisoryDismissReason}</span>
                    </p>
                  ) : showDismissBox ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={advisoryDismissReason}
                        onChange={(e) => setAdvisoryDismissReason(e.target.value)}
                        placeholder="Reason for dismissing advisory (min 6 chars)"
                        className="flex-1 min-w-[160px] h-8 px-2.5 rounded-control bg-code border border-strong text-xs text-ink-primary"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (advisoryDismissReason.trim().length >= 6) {
                            setAdvisoryDismissed(true);
                            setShowDismissBox(false);
                          }
                        }}
                      >
                        Confirm
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setShowDismissBox(false)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowDismissBox(true)}
                      className="text-xs text-ink-muted hover:text-ink-primary underline"
                    >
                      Dismiss advisory with rationale
                    </button>
                  )}
                </div>
              </div>
            ) : (
              !finding.ai_advisory && (
                <p className="text-xs text-ink-muted leading-relaxed">
                  Click Analyze to synthesize remediation guidance. Advisory output never modifies severity,
                  verification state, or workflow resolution. Target HTML is treated as untrusted input.
                </p>
              )
            )}
          </aside>
        </div>
      )}

      {activeTab === "evidence" && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink-primary tabular-nums">
              Sanitized evidence ({occurrences.length})
            </h2>
            <span className="text-xs text-ink-muted">
              Engine: {formatEngineName(finding.engine)}
            </span>
          </div>
          {occurrences.length > 0 ? (
            occurrences.map((occ) => (
              <CopyEvidenceBlock key={occ.id} label={occ.target_url} data={occ.evidence_summary} />
            ))
          ) : (
            <div className="rounded-md bg-sheet border border-subtle p-4 text-sm text-ink-muted">
              No occurrence payloads attached to this finding record.
            </div>
          )}
        </section>
      )}

      {activeTab === "occurrences" && (
        <div className="rounded-lg border border-subtle bg-sheet overflow-x-auto">
          <table role="grid" className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs text-ink-muted">
                <th className="py-2.5 px-4 font-medium">Target URL</th>
                <th className="py-2.5 px-4 font-medium">Location</th>
                <th className="py-2.5 px-4 font-medium">Engine</th>
                <th className="py-2.5 px-4 font-medium">Verification</th>
                <th className="py-2.5 px-4 font-medium text-right">Observed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {occurrences.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-4 text-center text-ink-muted">
                    Primary affected asset:{" "}
                    <code className="font-mono text-xs text-ink-primary">{finding.affected_asset}</code>
                  </td>
                </tr>
              ) : (
                occurrences.map((occ) => (
                  <tr key={occ.id} className="hover:bg-interactive/50 transition-colors duration-quick">
                    <td className="py-2.5 px-4 font-mono text-xs text-ink-primary max-w-xs truncate">
                      {occ.target_url}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-ink-secondary">
                      {occ.location || "root"}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-ink-secondary">
                      {occ.engine_version || formatEngineName(finding.engine)}
                    </td>
                    <td className="py-2.5 px-4">
                      <VerificationBadge verification={occ.verification || finding.verification} />
                    </td>
                    <td className="py-2.5 px-4 text-right text-xs text-ink-muted tabular-nums whitespace-nowrap">
                      {occ.snapshot_at ? formatDateUtc(occ.snapshot_at) : "N/A"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "retest" && (
        <section className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">Compatible Verification Retest</h2>
              <p className="text-sm text-ink-secondary mt-1">
                Launches a targeted re-check scoped to engine{" "}
                <span className="font-medium text-ink-primary">{formatEngineName(finding.engine)}</span>{" "}
                using the same origin mode.
              </p>
            </div>
            <Button loading={busy} onClick={handleRetest}>
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              Launch compatible retest
            </Button>
          </div>

          <div className="rounded-md bg-canvas border border-subtle p-4 flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-status-medium-fg shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-ink-secondary space-y-1.5 leading-relaxed">
              <p className="text-ink-primary font-medium">
                {resolvedDirectlyAllowed
                  ? "Verified retest evidence recorded — direct Resolved transition is unlocked."
                  : "Resolved state is locked pending compatible retest verification."}
              </p>
              <p>
                A finding marked <span className="font-medium text-ink-primary">Not reproducible</span> is not
                considered verified fixed. If a live retest is impossible (e.g., internal mitigation), use{" "}
                <button
                  type="button"
                  onClick={() => setActiveModal("manual_resolution")}
                  className="min-h-[24px] inline-flex items-center text-accent hover:underline font-medium"
                >
                  Assign / Manual resolve
                </button>{" "}
                with mandatory sign-off actor and rationale.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="rounded-control bg-code border border-subtle p-3.5 space-y-1.5 text-xs">
              <div className="section-label">Original Observation</div>
              <div className="font-mono text-ink-primary">{occurrences[0]?.target_url || finding.affected_asset}</div>
              <div className="flex items-center gap-2">
                <VerificationBadge verification={finding.verification} />
                <span className="text-ink-muted">{occurrences[0]?.snapshot_at ? formatDateUtc(occurrences[0].snapshot_at) : "Initial run"}</span>
              </div>
              <pre className="text-[11px] font-mono text-ink-secondary whitespace-pre-wrap break-words max-h-40 overflow-y-auto pt-1">
                {occurrences[0] ? JSON.stringify(occurrences[0].evidence_summary, null, 2) : "No captured payload."}
              </pre>
            </div>

            <div className="rounded-control bg-code border border-subtle p-3.5 space-y-1.5 text-xs">
              <div className="section-label">Latest Retest Snapshot</div>
              {occurrences.length >= 2 ? (
                <>
                  <div className="font-mono text-ink-primary">{occurrences[occurrences.length - 1].target_url}</div>
                  <div className="flex items-center gap-2">
                    <VerificationBadge verification={occurrences[occurrences.length - 1].verification || finding.verification} />
                    <span className="text-ink-muted">
                      {occurrences[occurrences.length - 1].snapshot_at ? formatDateUtc(occurrences[occurrences.length - 1].snapshot_at) : "Rerun"}
                    </span>
                  </div>
                  <pre className="text-[11px] font-mono text-ink-secondary whitespace-pre-wrap break-words max-h-40 overflow-y-auto pt-1">
                    {JSON.stringify(occurrences[occurrences.length - 1].evidence_summary, null, 2)}
                  </pre>
                </>
              ) : (
                <p className="text-ink-muted pt-2 leading-relaxed">
                  No rerun snapshot recorded yet. Launch a compatible retest above to populate side-by-side verification diff.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {activeTab === "activity" && (
        <div className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <h2 className="text-base font-semibold text-ink-primary">Workflow History &amp; Comments</h2>
          <form onSubmit={handlePostComment} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              aria-label="Add remediation comment"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add verification note, PR reference, or triage comment…"
              className="flex-1 h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-md bg-canvas border border-strong text-xs text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
            />
            <Button type="submit" size="sm" variant="outline" loading={busy}>
              Post comment
            </Button>
          </form>

          <div className="space-y-2 text-xs">
            {history.map((h) => (
              <div
                key={h.id}
                className="rounded-md bg-canvas border border-subtle px-3 py-2.5 space-y-1"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-ink-secondary capitalize">
                    {h.old_status.replace(/_/g, " ")} →{" "}
                    <span className="text-accent font-medium">{h.new_status.replace(/_/g, " ")}</span>
                    {h.new_severity ? ` · severity → ${h.new_severity}` : ""}
                  </span>
                  <span className="text-ink-muted tabular-nums whitespace-nowrap">
                    {formatDateUtc(h.changed_at)}
                  </span>
                </div>
                {h.rationale && <p className="text-ink-secondary">{h.rationale}</p>}
              </div>
            ))}
            {comments.map((c) => (
              <div
                key={c.id}
                className="rounded-md bg-elevated border border-subtle px-3 py-2 text-ink-primary"
              >
                {c.comment}
              </div>
            ))}
            {history.length === 0 && comments.length === 0 && (
              <p className="text-ink-muted py-2">No workflow transitions or comments recorded yet.</p>
            )}
          </div>
        </div>
      )}

      <FindingGovernanceModals
        activeModal={activeModal}
        currentSeverity={finding.severity}
        currentAssigneeId={finding.assignee_user_id || ""}
        currentDueAt={finding.due_at || ""}
        members={members}
        busy={busy}
        onClose={() => setActiveModal(null)}
        onSubmitPatch={submitGovernancePatch}
      />
    </div>
  );
}

export default function FindingDetailRetestPage() {
  return (
    <Suspense fallback={<DossierSkeleton />}>
      <FindingDetailRetestContent />
    </Suspense>
  );
}
