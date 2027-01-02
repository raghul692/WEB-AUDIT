"use client";

import React, { useCallback, useEffect, useId, useState } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Check, Copy, Download, Globe, Plus, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { downloadTextSafe } from "@/lib/download";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";

const DomainRevocationModal = dynamic(
  () => import("@/components/domain-revocation-modal").then((mod) => mod.DomainRevocationModal),
  { ssr: false }
);
import { DomainTopologyAsset } from "@/components/ui/instrument-assets";
import { PageHeader } from "@/components/ui/page-header";
import { WorkbenchSplitSkeleton } from "@/components/ui/skeleton";

interface TargetItem {
  id: string;
  domain: string;
  url: string;
  environment: string;
  verified: boolean;
  verification_method?: string;
}

export default function ProjectTargetsVerificationPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const envSelectId = useId();

  const [projectName, setProjectName] = useState("Project");
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<TargetItem | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [targetUrl, setTargetUrl] = useState("");
  const [environment, setEnvironment] = useState("production");

  const [challengeMethod, setChallengeMethod] = useState<"dns_txt" | "http_file">("dns_txt");
  const [challenge, setChallenge] = useState<{
    challenge_type: string;
    token: string;
    instruction: string;
  } | null>(null);
  const [copiedProof, setCopiedProof] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const [p, t] = await Promise.all([
        apiJson<{ id: string; name: string }>(`/api/v1/projects/${projectId}`),
        apiJson<unknown>(`/api/v1/targets?project_id=${projectId}`),
      ]);
      setProjectName(p.name);
      const list = normalizeList<TargetItem>(t);
      setTargets(list);
      setSelectedTarget((prev) => {
        if (prev) {
          const updated = list.find((item) => item.id === prev.id);
          if (updated) return updated;
        }
        return list.length > 0 ? list[0] : null;
      });
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load targets.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  async function handleAddTarget(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const created = await apiJson<TargetItem>(`/api/v1/projects/${projectId}/targets`, {
        method: "POST",
        body: JSON.stringify({ url: targetUrl.trim(), environment }),
      });
      setTargetUrl("");
      setRegisterOpen(false);
      setMessage(`Registered target ${created.domain}.`);
      setSelectedTarget(created);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register target.");
    }
  }

  async function handleStartChallenge(method: "dns_txt" | "http_file") {
    if (!selectedTarget) return;
    setChallengeMethod(method);
    setError("");
    setMessage("");
    try {
      const res = await apiJson<{ challenge_type: string; token: string; instruction: string }>(
        `/api/v1/targets/${selectedTarget.id}/verification-challenges?challenge_type=${method}`,
        { method: "POST" }
      );
      setChallenge(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate challenge.");
    }
  }

  async function handleVerifyNow(_liveCheck: boolean) {
    if (!selectedTarget || !challenge) return;
    setVerifying(true);
    setError("");
    setMessage("");
    try {
      await apiJson(
        `/api/v1/targets/${selectedTarget.id}/verification`,
        {
          method: "POST",
          body: JSON.stringify({
            token: challenge.token,
            challenge_type: challenge.challenge_type,
          }),
        }
      );
      setMessage(`Domain ${selectedTarget.domain} verified. Deep Audit mode is now unlocked.`);
      setChallenge(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Live verification failed—check DNS TXT or .well-known propagation."
      );
    } finally {
      setVerifying(false);
    }
  }

  function downloadWellKnownFile() {
    if (!challenge) return;
    downloadTextSafe(challenge.token, challenge.token, "text/plain;charset=utf-8");
  }

  async function copyInstruction() {
    if (!challenge) return;
    const res = await copyTextSafe(challenge.instruction);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setCopiedProof(true);
    setTimeout(() => setCopiedProof(false), 1800);
  }

  const subnav = buildProjectSubnav(projectId, { targets: targets.length });
  const verifiedCount = targets.filter((t) => t.verified).length;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref={`/dashboard/projects/${projectId}`}
          backLabel={projectName}
          title="Targets & domain verification"
          subtitle="Exact-host ownership verification is required before running deep or authenticated scans."
          badge="Project-scoped"
          syncedAt={syncedAt}
          refreshing={refreshing}
          onRefresh={() => void loadData(true)}
          actions={
            <>
              <Link
                href={`/dashboard/projects/${projectId}/scope`}
                className="h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
              >
                Scope rules
              </Link>
              <Button onClick={() => setRegisterOpen(true)}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Register target</span>
              </Button>
            </>
          }
        />

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      <DomainTopologyAsset verifiedCount={verifiedCount} totalCount={targets.length} />

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      )}
      {message && (
        <div
          className="rounded-control bg-status-verified-bg border border-status-verified-border px-4 py-3 text-sm text-status-verified-fg"
          role="status"
        >
          {message}
        </div>
      )}

      {loading ? (
        <WorkbenchSplitSkeleton />
      ) : targets.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No target origins registered"
          description="Add a website URL to generate a DNS TXT or HTTPS .well-known ownership challenge."
          action={<Button onClick={() => setRegisterOpen(true)}>Register target</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 rounded-inner border border-subtle bg-sheet overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs text-ink-muted font-medium">
                  <th className="py-2.5 px-4">Origin</th>
                  <th className="py-2.5 px-4">Environment</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {targets.map((t) => {
                  const selected = selectedTarget?.id === t.id;
                  return (
                    <tr
                      key={t.id}
                      className={`transition-colors duration-quick ${
                        selected ? "bg-interactive" : "hover:bg-elevated"
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/dashboard/projects/${projectId}/targets/${t.id}`}
                            className="min-h-[24px] inline-flex items-center font-mono text-ink-primary hover:text-accent hover:underline"
                          >
                            {t.domain}
                          </Link>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setSelectedTarget(t);
                              setChallenge(null);
                            }}
                            className="min-h-11 sm:min-h-7 px-2 rounded-tag border border-subtle text-xs text-ink-secondary hover:text-ink-primary hover:border-strong"
                          >
                            {selected ? "Selected" : "Verify"}
                          </button>
                        </div>
                        <div className="font-mono text-xs text-ink-muted truncate max-w-xs mt-0.5">
                          {t.url}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-secondary capitalize">
                        {t.environment}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-medium">
                        {t.verified ? (
                          <span className="text-status-verified-fg inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Verified
                          </span>
                        ) : (
                          <span className="text-status-medium-fg">Pending</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedTarget && (
            <div className="lg:col-span-6 rounded-inner bg-elevated border border-subtle p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink-primary">
                    Verify ownership for <span className="font-mono">{selectedTarget.domain}</span>
                  </h2>
                  <p className="text-xs text-ink-secondary mt-1">
                    Choose DNS TXT or HTTPS file verification. Challenge tokens expire in 48 hours.
                  </p>
                </div>
                {selectedTarget.verified && (
                  <Button size="sm" variant="outline" onClick={() => setRevokeModalOpen(true)}>
                    Revoke proof
                  </Button>
                )}
              </div>

              <div
                role="tablist"
                aria-label="Verification method"
                className="inline-flex p-0.5 rounded-control bg-sheet border border-subtle"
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
                  <div className="rounded-control bg-code border border-subtle p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="section-label">Challenge Instruction</span>
                      <button
                        type="button"
                        onClick={() => void copyInstruction()}
                        className="inline-flex items-center gap-1 min-h-11 sm:min-h-8 px-2 rounded-tag text-xs text-accent hover:underline"
                      >
                        {copiedProof ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {copiedProof ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="font-mono text-xs text-ink-primary whitespace-pre-wrap break-all">
                      {challenge.instruction}
                    </pre>
                    <div className="font-mono text-xs text-ink-muted break-all">
                      Token: {challenge.token}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {challenge.challenge_type === "http_file" && (
                      <Button variant="outline" size="sm" onClick={downloadWellKnownFile}>
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download Proof File</span>
                      </Button>
                    )}
                    <Button loading={verifying} onClick={() => void handleVerifyNow(true)}>
                      Verify live DNS / HTTP
                    </Button>
                    <Button
                      variant="outline"
                      loading={verifying}
                      onClick={() => void handleVerifyNow(false)}
                    >
                      Confirm Local Dev Proof
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="outline" onClick={() => void handleStartChallenge(challengeMethod)}>
                  Generate {challengeMethod === "dns_txt" ? "DNS TXT" : "HTTPS .well-known"} Challenge
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <Modal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Register target domain"
        description="Bind an HTTP/HTTPS origin to this project."
        footer={
          <>
            <Button variant="outline" onClick={() => setRegisterOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-target-form">
              Register target
            </Button>
          </>
        }
      >
        <form id="add-target-form" onSubmit={handleAddTarget} className="space-y-3.5">
          <Input
            label="Website URL"
            type="url"
            required
            placeholder="https://app.yourcompany.com"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            className="font-mono"
          />
          <div className="space-y-1.5">
            <label
              htmlFor={envSelectId}
              className="block text-xs font-medium text-ink-secondary"
            >
              Environment
            </label>
            <select
              id={envSelectId}
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-sm text-ink-primary focus:border-focus"
            >
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>
          </div>
        </form>
      </Modal>

      <DomainRevocationModal
        open={revokeModalOpen}
        targetId={selectedTarget?.id}
        domain={selectedTarget?.domain || ""}
        onClose={() => setRevokeModalOpen(false)}
        onRevoked={() => void loadData()}
      />
    </div>
  );
}
