"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, ScrollText, ShieldCheck, Vault } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, formatEngineName, normalizeList } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { CopyEvidenceBlock } from "@/components/copy-evidence-block";
import { CodeWell } from "@/components/ui/code-well";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";

interface StoredArtifact {
  id: string;
  scan_run_id: string;
  occurrence_id: string;
  content_type: string;
  sanitized: boolean;
  redaction_state: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
}

interface FindingArtifactSource {
  id: string;
  rule_id: string;
  engine: string;
  category: string;
  title: string;
  affected_asset: string;
  description: string;
  created_at: string;
}

type VaultView = "artifacts" | "excerpts";
type ExcerptFilter = "all" | "security" | "browser" | "a11y";

const SECURITY_ENGINES = new Set([
  "http_headers",
  "dns_tls",
  "tls",
  "tls_probe",
  "zap_nuclei",
  "nuclei",
  "nuclei_bounded",
  "semgrep",
  "backend_runtime",
  "deep_audit",
  "cloud_iac",
]);

const BROWSER_ENGINES = new Set([
  "browser",
  "lighthouse",
  "quality_lh",
  "seo",
  "quality_seo",
  "compatibility",
  "pwa",
  "crawler",
  "reliability",
]);

function classifyArtifact(i: FindingArtifactSource): Exclude<ExcerptFilter, "all"> {
  if (i.engine === "axe" || i.engine === "quality_axe" || i.category === "accessibility") {
    return "a11y";
  }
  if (SECURITY_ENGINES.has(i.engine) || i.category === "security") {
    return "security";
  }
  if (BROWSER_ENGINES.has(i.engine)) {
    return "browser";
  }
  return "a11y";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatArtifactPreview(payload: unknown): string[] {
  if (typeof payload === "string") return payload.split("\n").slice(0, 40);
  try {
    return JSON.stringify(payload, null, 2).split("\n").slice(0, 40);
  } catch {
    return ["Unable to format artifact payload."];
  }
}

export default function EvidenceVaultPage() {
  const [view, setView] = useState<VaultView>("artifacts");
  const [artifacts, setArtifacts] = useState<StoredArtifact[]>([]);
  const [excerpts, setExcerpts] = useState<FindingArtifactSource[]>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState("");
  const [selectedExcerptId, setSelectedExcerptId] = useState("");
  const [excerptFilter, setExcerptFilter] = useState<ExcerptFilter>("all");
  const [artifactContent, setArtifactContent] = useState<unknown>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [contentError, setContentError] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadVault = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [artRes, findRes] = await Promise.allSettled([
        apiJson<unknown>("/api/v1/evidence?limit=50"),
        apiJson<unknown>("/api/v1/findings?limit=40"),
      ]);
      const artList =
        artRes.status === "fulfilled" ? normalizeList<StoredArtifact>(artRes.value) : [];
      const findList =
        findRes.status === "fulfilled" ? normalizeList<FindingArtifactSource>(findRes.value) : [];

      setArtifacts(artList);
      setExcerpts(findList);
      if (artList.length > 0) {
        setSelectedArtifactId((prev) =>
          artList.some((a) => a.id === prev) ? prev : artList[0].id
        );
      } else if (findList.length > 0) {
        setView("excerpts");
      }
      if (findList.length > 0) {
        setSelectedExcerptId((prev) =>
          findList.some((f) => f.id === prev) ? prev : findList[0].id
        );
      }
      if (artRes.status === "rejected" && findRes.status === "rejected") {
        throw artRes.reason;
      }
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evidence vault.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const selectedArtifact =
    artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0] || null;

  useEffect(() => {
    if (!selectedArtifact) {
      setArtifactContent(null);
      return;
    }
    let active = true;
    setLoadingContent(true);
    setContentError("");
    apiJson<unknown>(`/api/v1/evidence/${selectedArtifact.id}/content`)
      .then((data) => {
        if (active) setArtifactContent(data);
      })
      .catch((err) => {
        if (active) {
          setArtifactContent(null);
          setContentError(err instanceof Error ? err.message : "Unable to stream artifact content.");
        }
      })
      .finally(() => {
        if (active) setLoadingContent(false);
      });
    return () => {
      active = false;
    };
  }, [selectedArtifact]);

  const visibleExcerpts = excerpts.filter(
    (item) => excerptFilter === "all" || classifyArtifact(item) === excerptFilter
  );
  const selectedExcerpt =
    visibleExcerpts.find((i) => i.id === selectedExcerptId) || visibleExcerpts[0] || null;

  function exportManifest() {
    const payload = view === "artifacts" ? artifacts : visibleExcerpts;
    downloadTextSafe(
      JSON.stringify(payload, null, 2),
      `evidence-vault-${view}.json`,
      "application/json"
    );
  }

  const vaultTabs = [
    { value: "artifacts" as const, label: "Stored artifacts", badge: artifacts.length },
    { value: "excerpts" as const, label: "Finding excerpts", badge: excerpts.length },
  ];

  const excerptTabs = [
    { value: "all" as const, label: "All", badge: excerpts.length },
    {
      value: "security" as const,
      label: "Headers & Security",
      badge: excerpts.filter((i) => classifyArtifact(i) === "security").length,
    },
    {
      value: "browser" as const,
      label: "Browser, Perf & SEO",
      badge: excerpts.filter((i) => classifyArtifact(i) === "browser").length,
    },
    {
      value: "a11y" as const,
      label: "A11y, Privacy & Content",
      badge: excerpts.filter((i) => classifyArtifact(i) === "a11y").length,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evidence vault"
        subtitle="Sanitized, SHA-256 verified artifacts and redacted finding captures retained from completed scans."
        badge="Secrets redacted"
        syncedAt={syncedAt}
        refreshing={loading}
        onRefresh={() => void loadVault()}
        actions={
          <>
            <Link
              href="/dashboard/evidence-access-log"
              className="h-8 min-h-[44px] sm:min-h-[32px] px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive inline-flex items-center gap-1.5 transition-colors duration-quick"
            >
              <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Access audit log</span>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={exportManifest}
              disabled={artifacts.length === 0 && visibleExcerpts.length === 0}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export manifest</span>
            </Button>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void loadVault()}>
            Retry
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          ariaLabel="Evidence vault mode"
          idPrefix="vault-mode"
          options={vaultTabs}
          value={view}
          onChange={setView}
        />

        {view === "excerpts" && (
          <Tabs
            ariaLabel="Excerpt category filter"
            idPrefix="excerpt-filter"
            options={excerptTabs}
            value={excerptFilter}
            onChange={setExcerptFilter}
          />
        )}
      </div>

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : view === "artifacts" ? (
        artifacts.length === 0 ? (
          <EmptyState
            icon={Vault}
            title="No stored evidence artifacts yet"
            description="Completed scan runs store redacted JSON, HTTP header, and DOM snapshots here with SHA-256 checksums."
            action={
              excerpts.length > 0 ? (
                <Button variant="outline" size="sm" onClick={() => setView("excerpts")}>
                  Browse {excerpts.length} finding excerpts
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rounded-outer panel-machined border border-subtle overflow-x-auto">
              <table role="grid" className="w-full min-w-[480px] border-collapse text-left">
                <thead>
                  <tr className="bg-rail border-b border-subtle text-xs text-ink-muted">
                    <th className="py-2.5 px-4 font-medium">SHA-256 Digest</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Size</th>
                    <th className="py-2.5 px-4 font-medium text-right">Redaction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle text-sm">
                  {artifacts.map((art) => {
                    const isSelected = selectedArtifact?.id === art.id;
                    return (
                      <tr
                        key={art.id}
                        className={`transition-colors duration-quick ${
                          isSelected ? "bg-interactive" : "hover:bg-elevated/70"
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedArtifactId(art.id)}
                            className="min-h-[36px] w-full text-left block hover:text-accent transition-colors duration-quick rounded-sm"
                          >
                            <div className="font-mono text-xs text-ink-primary">
                              {art.sha256.slice(0, 16)}…
                            </div>
                            <div className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                              Scan {art.scan_run_id.slice(0, 8)} · {formatDateUtc(art.created_at)}
                            </div>
                          </button>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-ink-secondary">
                          {art.content_type}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-ink-secondary tabular-nums">
                          {formatBytes(art.size_bytes)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-tag bg-status-verified-bg border border-status-verified-border text-xs font-medium text-status-verified-fg">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            {art.redaction_state || "Redacted"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {selectedArtifact && (
              <aside className="lg:col-span-5 rounded-outer panel-machined border border-subtle overflow-hidden">
                <div className="px-5 py-3.5 bg-rail border-b border-subtle flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink-primary font-mono">
                    Artifact {selectedArtifact.id.slice(0, 8)}
                  </h2>
                  <Link
                    href={`/dashboard/scan/${selectedArtifact.scan_run_id}/evidence`}
                    className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open scan ledger</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>

                <div className="p-5 space-y-4">
                  <dl className="divide-y divide-subtle text-xs">
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-ink-muted">SHA-256</dt>
                      <dd className="font-mono text-ink-primary truncate max-w-[220px]">
                        {selectedArtifact.sha256}
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-ink-muted">Media type</dt>
                      <dd className="font-mono text-ink-secondary">{selectedArtifact.content_type}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-ink-muted">Payload size</dt>
                      <dd className="text-ink-secondary tabular-nums">
                        {formatBytes(selectedArtifact.size_bytes)}
                      </dd>
                    </div>
                  </dl>

                  {contentError ? (
                    <div className="rounded-control bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg">
                      {contentError}
                    </div>
                  ) : loadingContent ? (
                    <TableRowsSkeleton rows={3} />
                  ) : (
                    <CodeWell
                      label="Sanitized Artifact Stream"
                      lines={formatArtifactPreview(artifactContent).map((text) => ({ text }))}
                    />
                  )}
                </div>
              </aside>
            )}
          </div>
        )
      ) : visibleExcerpts.length === 0 ? (
        <EmptyState
          icon={Vault}
          title="No sanitized excerpts match this filter"
          description="Run an audit scan to capture redacted headers, DOM checks, and catalog probes."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-outer panel-machined border border-subtle overflow-x-auto">
            <table role="grid" className="w-full min-w-[460px] border-collapse text-left">
              <thead>
                <tr className="bg-rail border-b border-subtle text-xs text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Observation</th>
                  <th className="py-2.5 px-4 font-medium">Engine</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {visibleExcerpts.map((item) => {
                  const isSelected = selectedExcerpt?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-elevated/70"
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedExcerptId(item.id)}
                          className="min-h-[24px] w-full text-left block hover:text-accent transition-colors duration-quick rounded-sm"
                        >
                          <div className="font-medium text-ink-primary truncate max-w-xs">
                            {item.title}
                          </div>
                          <div className="font-mono text-xs text-ink-muted truncate max-w-xs">
                            {item.rule_id} · {item.affected_asset}
                          </div>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary">
                        {formatEngineName(item.engine)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span className="px-2 py-0.5 rounded-tag bg-status-verified-bg border border-status-verified-border text-xs font-medium text-status-verified-fg">
                          Redacted
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selectedExcerpt && (
            <aside className="lg:col-span-5 rounded-outer panel-machined border border-subtle overflow-hidden">
              <div className="px-5 py-3.5 bg-rail border-b border-subtle flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink-primary truncate">
                  {selectedExcerpt.title}
                </h2>
                <span className="text-xs font-medium text-status-verified-fg shrink-0">
                  Redacted
                </span>
              </div>
              <div className="p-5 space-y-4">
                <dl className="divide-y divide-subtle text-xs">
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-ink-muted">Rule ID</dt>
                    <dd className="font-mono text-ink-primary">{selectedExcerpt.rule_id}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-ink-muted">Asset</dt>
                    <dd className="font-mono text-ink-secondary truncate max-w-xs">
                      {selectedExcerpt.affected_asset}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-ink-muted">Secret redaction</dt>
                    <dd className="text-status-verified-fg font-medium">
                      Bearer / Cookie / Key stripped
                    </dd>
                  </div>
                </dl>
                <CopyEvidenceBlock
                  label={selectedExcerpt.rule_id}
                  data={{
                    finding_id: selectedExcerpt.id,
                    engine: selectedExcerpt.engine,
                    affected_asset: selectedExcerpt.affected_asset,
                    summary: selectedExcerpt.description,
                  }}
                />
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
