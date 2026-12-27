"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Check, Copy, Play, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { DomainRevocationModal } from "@/components/domain-revocation-modal";
import { Button } from "@/components/ui/button";
import { CodeWell } from "@/components/ui/code-well";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface ProjectDetail {
  id: string;
  name: string;
}

interface TargetDetail {
  id: string;
  domain: string;
  url: string;
  environment: string;
  verified: boolean;
  verification_method?: string;
}

interface ScopeRuleItem {
  id?: string;
  pattern: string;
  is_include: boolean;
  rule_type: string;
}

interface ScanSummary {
  id: string;
  target_id: string;
  mode: string;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
  created_at: string;
}

export default function ProjectTargetDetailPage() {
  const params = useParams<{ id: string; targetId: string }>();
  const projectId = params.id;
  const targetId = params.targetId;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [target, setTarget] = useState<TargetDetail | null>(null);
  const [rules, setRules] = useState<ScopeRuleItem[]>([]);
  const [scans, setScans] = useState<ScanSummary[]>([]);
  const [scopeWarning, setScopeWarning] = useState("");
  const [scansWarning, setScansWarning] = useState("");
  const [challengeMethod, setChallengeMethod] = useState<"dns_txt" | "http_file">("dns_txt");
  const [challenge, setChallenge] = useState<{
    challenge_type: string;
    token: string;
    instruction: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const loadTarget = useCallback(async () => {
    setLoading(true);
    setError("");
    setScopeWarning("");
    setScansWarning("");
    try {
      const [p, t, scopeRes, scansRes] = await Promise.allSettled([
        apiJson<ProjectDetail>(`/api/v1/projects/${projectId}`),
        apiJson<TargetDetail>(`/api/v1/targets/${targetId}`),
        apiJson<{ rules?: ScopeRuleItem[] }>(`/api/v1/targets/${targetId}/scope`),
        apiJson<unknown>(`/api/v1/projects/${projectId}/scans`),
      ]);

      if (p.status === "rejected") {
        throw p.reason;
      }
      if (t.status === "rejected") {
        throw t.reason;
      }

      setProject(p.value);
      setTarget(t.value);

      if (scopeRes.status === "fulfilled") {
        setRules(Array.isArray(scopeRes.value.rules) ? scopeRes.value.rules : []);
      } else {
        setRules([]);
        setScopeWarning("Could not load scope rules for this target.");
      }

      if (scansRes.status === "fulfilled") {
        const list = normalizeList<ScanSummary>(scansRes.value);
        setScans(list.filter((item) => item.target_id === targetId));
      } else {
        setScans([]);
        setScansWarning("Could not load recent scan runs for this target.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load target detail.");
    } finally {
      setLoading(false);
    }
  }, [projectId, targetId]);

  useEffect(() => {
    void loadTarget();
  }, [loadTarget]);

  async function handleStartChallenge(method: "dns_txt" | "http_file") {
    setChallengeMethod(method);
    setError("");
    setMsg("");
    try {
      const res = await apiJson<{ challenge_type: string; token: string; instruction: string }>(
        `/api/v1/targets/${targetId}/verification-challenges?challenge_type=${method}`,
        { method: "POST" }
      );
      setChallenge(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create challenge.");
    }
  }

  async function handleCheckVerification() {
    if (!challenge) return;
    setVerifying(true);
    setError("");
    setMsg("");
    try {
      await apiJson(
        `/api/v1/targets/${targetId}/verification`,
        {
          method: "POST",
          body: JSON.stringify({
            token: challenge.token,
            challenge_type: challenge.challenge_type,
          }),
        }
      );
      setMsg(`Domain ownership verified for ${target?.domain || "target"}.`);
      setChallenge(null);
      await loadTarget();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification check failed.");
    } finally {
      setVerifying(false);
    }
  }

  async function copyInstruction() {
    if (!challenge) return;
    const res = await copyTextSafe(challenge.instruction);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const subnav = buildProjectSubnav(projectId);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/dashboard/projects/${projectId}/targets`}
                className="text-xs text-ink-secondary hover:text-ink-primary"
              >
                ← {project?.name || "Project"} / Targets
              </Link>
              <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-muted">
                Project-scoped
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="text-2xl font-semibold font-mono text-ink-primary tracking-tight">
                {target?.domain || targetId.slice(0, 8)}
              </h1>
              {target && (
                <span
                  className={`px-2 py-0.5 rounded-tag border text-xs font-medium ${
                    target.verified
                      ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                      : "bg-status-medium-bg border-status-medium-border text-status-medium-fg"
                  }`}
                >
                  {target.verified ? "Verified" : "Unverified (Public mode only)"}
                </span>
              )}
            </div>
            {target && (
              <p className="text-xs text-ink-secondary mt-0.5">
                <span className="font-mono">{target.url}</span> ·{" "}
                <span className="capitalize">{target.environment}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {target?.verified && (
              <Button size="sm" variant="outline" onClick={() => setRevokeModalOpen(true)}>
                Revoke proof
              </Button>
            )}
            <Link
              href={`/dashboard/projects/${projectId}/scope`}
              className="h-9 min-h-11 sm:min-h-9 px-3 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
            >
              Edit scope rules
            </Link>
            <Link
              href={`/dashboard/scan-setup?project_id=${projectId}&target_id=${targetId}`}
              className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center gap-1.5 transition-colors duration-quick"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run scan</span>
            </Link>
          </div>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadTarget()}>
            Retry
          </Button>
        </div>
      )}
      {msg && (
        <div
          className="rounded-control bg-status-verified-bg border border-status-verified-border px-4 py-3 text-sm text-status-verified-fg"
          role="status"
        >
          {msg}
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink-primary">Domain Ownership Proof</h2>
              {target?.verified && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-status-verified-fg">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  {target.verification_method || "verified"}
                </span>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Ownership verification method"
              className="inline-flex p-0.5 rounded-control bg-elevated border border-subtle"
            >
              <button
                type="button"
                role="tab"
                aria-selected={challengeMethod === "dns_txt"}
                onClick={() => void handleStartChallenge("dns_txt")}
                className={`h-8 min-h-11 sm:min-h-8 px-3 rounded-tag text-xs font-medium transition-colors duration-quick ${
                  challengeMethod === "dns_txt"
                    ? "bg-interactive text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                DNS TXT record
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={challengeMethod === "http_file"}
                onClick={() => void handleStartChallenge("http_file")}
                className={`h-8 min-h-11 sm:min-h-8 px-3 rounded-tag text-xs font-medium transition-colors duration-quick ${
                  challengeMethod === "http_file"
                    ? "bg-interactive text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                HTTPS .well-known file
              </button>
            </div>

            {challenge ? (
              <div className="space-y-3">
                <CodeWell
                  label="Verification proof instruction"
                  lines={[
                    { text: challenge.instruction, variant: "fix" },
                    { text: `Token: ${challenge.token}`, variant: "default" },
                  ]}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => void copyInstruction()}>
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copied ? "Copied" : "Copy proof"}</span>
                  </Button>
                  <Button size="sm" loading={verifying} onClick={() => void handleCheckVerification()}>
                    Verify domain
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleStartChallenge(challengeMethod)}
              >
                Generate verification challenge
              </Button>
            )}
          </section>

          <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink-primary">Active Scope Rules</h2>
              <span className="text-xs text-ink-muted tabular-nums">{rules.length} rules</span>
            </div>
            {scopeWarning ? (
              <p className="text-xs text-status-medium-fg">{scopeWarning}</p>
            ) : rules.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No custom exclusions or include prefixes configured yet. Default safe-crawl rules apply.
              </p>
            ) : (
              <div className="divide-y divide-subtle text-xs">
                {rules.map((r, i) => (
                  <div
                    key={r.id || `${r.pattern}-${i}`}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <span className="font-mono text-ink-primary truncate">{r.pattern}</span>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-tag border ${
                        r.is_include
                          ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                          : "bg-status-medium-bg border-status-medium-border text-status-medium-fg"
                      }`}
                    >
                      {r.is_include ? "Include" : "Exclude"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-2 rounded-inner bg-sheet border border-subtle overflow-x-auto">
            <div className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink-primary">Recent Scans for Target</h2>
              <span className="text-xs text-ink-muted tabular-nums">{scans.length} runs</span>
            </div>
            {scansWarning ? (
              <div className="p-5 text-sm text-status-medium-fg">{scansWarning}</div>
            ) : scans.length === 0 ? (
              <div className="p-5 text-sm text-ink-muted">
                No scan runs recorded for this target yet.
              </div>
            ) : (
              <table className="w-full min-w-max border-collapse text-left">
                <thead>
                  <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                    <th className="py-2 px-4">Run ID</th>
                    <th className="py-2 px-4">State</th>
                    <th className="py-2 px-4">Mode</th>
                    <th className="py-2 px-4 text-right">Coverage</th>
                    <th className="py-2 px-4 text-right">Posture Index</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle text-sm">
                  {scans.map((s) => (
                    <tr key={s.id} className="hover:bg-elevated transition-colors duration-quick">
                      <td className="py-2.5 px-4">
                        <Link
                          href={`/dashboard/scan/${s.id}`}
                          className="font-mono text-xs text-ink-primary hover:text-accent hover:underline"
                        >
                          {s.id.slice(0, 8)}…
                        </Link>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary capitalize">
                        {s.state.replace(/_/g, " ")}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary capitalize">{s.mode}</td>
                      <td className="py-2.5 px-4 text-right text-xs text-ink-primary tabular-nums">
                        {typeof s.coverage_pct === "number" ? `${s.coverage_pct}%` : "N/A"}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs text-ink-primary tabular-nums">
                        {typeof s.risk_score === "number" ? `${s.risk_score} / 100` : "N/A"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}

      <DomainRevocationModal
        open={revokeModalOpen}
        targetId={target?.id}
        domain={target?.domain || ""}
        onClose={() => setRevokeModalOpen(false)}
        onRevoked={() => void loadTarget()}
      />
    </div>
  );
}
