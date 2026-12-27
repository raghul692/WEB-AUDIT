"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Vault } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatEngineName, normalizeList } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { CopyEvidenceBlock } from "@/components/copy-evidence-block";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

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

type EvidenceFilter = "all" | "security" | "browser" | "a11y";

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

function classifyArtifact(i: FindingArtifactSource): Exclude<EvidenceFilter, "all"> {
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

function matchesFilter(item: FindingArtifactSource, filter: EvidenceFilter): boolean {
  if (filter === "all") return true;
  return classifyArtifact(item) === filter;
}

export default function EvidenceVaultPage() {
  const [items, setItems] = useState<FindingArtifactSource[]>([]);
  const [filter, setFilter] = useState<EvidenceFilter>("all");
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiJson<unknown>("/api/v1/findings?limit=40");
      const list = normalizeList<FindingArtifactSource>(res);
      setItems(list);
      if (list.length > 0) setSelectedId(list[0].id);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evidence vault");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvidence();
  }, [loadEvidence]);

  const securityCount = items.filter((i) => classifyArtifact(i) === "security").length;
  const browserCount = items.filter((i) => classifyArtifact(i) === "browser").length;
  const a11yCount = items.filter((i) => classifyArtifact(i) === "a11y").length;
  const visible = items.filter((i) => matchesFilter(i, filter));
  const selected = visible.find((i) => i.id === selectedId) || visible[0];

  function exportManifest() {
    downloadTextSafe(
      JSON.stringify(visible, null, 2),
      "sanitized-evidence-manifest.json",
      "application/json"
    );
  }

  const filterTabs: { id: EvidenceFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: items.length },
    { id: "security", label: "Headers & Security", count: securityCount },
    { id: "browser", label: "Browser, Perf & SEO", count: browserCount },
    { id: "a11y", label: "A11y, Privacy & Content", count: a11yCount },
  ];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">
            Evidence vault
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Sanitized, checksum-verified artifacts retained from completed scans. Secrets are redacted before storage.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={exportManifest} disabled={visible.length === 0}>
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export manifest
        </Button>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadEvidence}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Evidence engine filter"
        className="inline-flex flex-wrap max-w-full p-0.5 rounded-md bg-sheet border border-subtle gap-0.5"
      >
        {filterTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={filter === t.id}
            onClick={() => setFilter(t.id)}
            className={`min-h-[44px] sm:min-h-[30px] px-3 rounded text-xs whitespace-nowrap inline-flex items-center gap-1.5 tabular-nums transition-colors duration-quick ${
              filter === t.id
                ? "bg-interactive text-ink-primary font-semibold"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            <span>{t.label}</span>
            <span className="text-ink-muted">({t.count})</span>
          </button>
        ))}
      </div>

      {loading ? (
        <TableRowsSkeleton rows={5} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Vault}
          title="No sanitized artifacts in vault"
          description="Run an audit scan to capture redacted headers, DOM checks, and catalog probes."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-lg border border-subtle bg-sheet overflow-x-auto">
            <table role="grid" className="w-full min-w-[460px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs text-ink-muted">
                  <th className="py-2.5 px-4 font-medium">Artifact</th>
                  <th className="py-2.5 px-4 font-medium">Engine</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {visible.map((item) => {
                  const isSelected = selected?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-interactive/50"
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedId(item.id)}
                          className="min-h-[24px] w-full text-left block hover:text-accent transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
                        >
                          <div className="font-medium text-ink-primary truncate max-w-xs">{item.title}</div>
                          <div className="font-mono text-xs text-ink-muted truncate max-w-xs">
                            {item.rule_id} · {item.affected_asset}
                          </div>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary">
                        {formatEngineName(item.engine)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span className="px-2 py-0.5 rounded bg-status-verified-bg border border-status-verified-border text-xs font-medium text-status-verified-fg">
                          Redacted
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selected && (
            <aside className="lg:col-span-5 rounded-lg bg-elevated border border-subtle p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink-primary">{selected.title}</h2>
                <span className="text-xs font-medium text-status-verified-fg">Redacted</span>
              </div>
              <div className="divide-y divide-subtle text-xs">
                <div className="py-2 flex justify-between gap-3">
                  <span className="text-ink-muted">Rule ID</span>
                  <span className="font-mono text-ink-primary">{selected.rule_id}</span>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <span className="text-ink-muted">Asset</span>
                  <span className="font-mono text-ink-secondary truncate max-w-xs">
                    {selected.affected_asset}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <span className="text-ink-muted">Secret redaction</span>
                  <span className="text-status-verified-fg font-medium">Bearer / Cookie / Key stripped</span>
                </div>
              </div>
              <CopyEvidenceBlock
                label={selected.rule_id}
                data={{
                  finding_id: selected.id,
                  engine: selected.engine,
                  affected_asset: selected.affected_asset,
                  summary: selected.description,
                }}
              />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
