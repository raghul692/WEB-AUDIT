"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download, Vault } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatEngineName, normalizeList } from "@/lib/api-utils";
import { downloadTextSafe } from "@/lib/download";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { CopyEvidenceBlock } from "@/components/copy-evidence-block";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface FindingEvidenceSource {
  id: string;
  rule_id: string;
  engine: string;
  category: string;
  title: string;
  affected_asset: string;
  description: string;
  created_at: string;
}

interface OccurrenceRecord {
  id: string;
  scan_run_id: string;
  target_url: string;
  location: string | null;
  evidence_ref: string | null;
  evidence_summary: unknown;
  evidence_source: string;
  engine_version: string;
  verification: string;
  snapshot_at: string;
}

interface ArtifactMeta {
  id: string;
  occurrence_id: string;
  content_type: string;
  sanitized: boolean;
  redaction_state: string;
  size_bytes: number;
  sha256: string;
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

function classifyEvidenceItem(i: FindingEvidenceSource): Exclude<EvidenceFilter, "all"> {
  if (i.engine === "axe" || i.engine === "quality_axe" || i.category === "accessibility") {
    return "a11y";
  }
  if (SECURITY_ENGINES.has(i.engine) || i.category === "security") {
    return "security";
  }
  if (BROWSER_ENGINES.has(i.engine)) {
    return "browser";
  }
  // Content, trust, and privacy observations belong in DOM, A11y & Content
  return "a11y";
}

function matchesEvidenceFilter(item: FindingEvidenceSource, filter: EvidenceFilter): boolean {
  if (filter === "all") return true;
  return classifyEvidenceItem(item) === filter;
}

export default function ScanEvidencePage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [items, setItems] = useState<FindingEvidenceSource[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [artifactsByOcc, setArtifactsByOcc] = useState<Record<string, ArtifactMeta>>({});
  const [occurrencesByFinding, setOccurrencesByFinding] = useState<Record<string, OccurrenceRecord[]>>({});
  const [loadingOcc, setLoadingOcc] = useState(false);
  const [filter, setFilter] = useState<EvidenceFilter>("all");
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    try {
      const [findRes, artRes] = await Promise.all([
        apiJson<unknown>(`/api/v1/findings?scan_id=${scanId}&limit=100`),
        apiJson<unknown>(`/api/v1/evidence?scan_id=${scanId}&limit=200`).catch(() => []),
      ]);
      const list = normalizeList<FindingEvidenceSource>(findRes);
      const totalVal =
        typeof findRes === "object" &&
        findRes !== null &&
        typeof (findRes as { total?: unknown }).total === "number"
          ? (findRes as { total: number }).total
          : list.length;
      const arts = normalizeList<ArtifactMeta>(artRes);
      const artMap: Record<string, ArtifactMeta> = {};
      for (const a of arts) {
        if (a.occurrence_id) artMap[a.occurrence_id] = a;
      }
      setItems(list);
      setTotalCount(totalVal);
      setArtifactsByOcc(artMap);
      if (list.length > 0) setSelectedId((prev) => prev || list[0].id);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scan evidence");
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence]);

  const securityCount = items.filter((i) => classifyEvidenceItem(i) === "security").length;
  const browserCount = items.filter((i) => classifyEvidenceItem(i) === "browser").length;
  const a11yCount = items.filter((i) => classifyEvidenceItem(i) === "a11y").length;
  const visible = items.filter((i) => matchesEvidenceFilter(i, filter));
  const selected = visible.find((i) => i.id === selectedId) || visible[0];

  useEffect(() => {
    if (!selected) return;
    if (occurrencesByFinding[selected.id]) return;
    let active = true;
    setLoadingOcc(true);
    apiJson<unknown>(`/api/v1/findings/${selected.id}/occurrences`)
      .then((res) => {
        if (!active) return;
        const occList = normalizeList<OccurrenceRecord>(res).filter(
          (o) => !o.scan_run_id || o.scan_run_id === scanId
        );
        setOccurrencesByFinding((prev) => ({ ...prev, [selected.id]: occList }));
      })
      .catch(() => {
        if (active) {
          setOccurrencesByFinding((prev) => ({ ...prev, [selected.id]: [] }));
        }
      })
      .finally(() => {
        if (active) setLoadingOcc(false);
      });
    return () => {
      active = false;
    };
  }, [selected, scanId, occurrencesByFinding]);

  const selectedOccurrences = selected ? occurrencesByFinding[selected.id] : undefined;

  function exportManifest() {
    const manifest = visible.map((item) => ({
      ...item,
      occurrences: occurrencesByFinding[item.id] || [],
    }));
    downloadTextSafe(
      JSON.stringify(manifest, null, 2),
      `scan-${scanId.slice(0, 8)}-evidence.json`,
      "application/json"
    );
  }

  const subnav = buildScanSubnav(scanId, { findings: totalCount });

  const filterTabs: { id: EvidenceFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: items.length },
    { id: "security", label: "Headers & Security", count: securityCount },
    { id: "browser", label: "Browser, Perf & SEO", count: browserCount },
    { id: "a11y", label: "A11y, Privacy & Content", count: a11yCount },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href={`/dashboard/scan/${scanId}`}
              className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary transition-colors duration-quick"
            >
              ← Scan <span className="font-mono ml-1">{scanId.slice(0, 8)}</span>
            </Link>
            <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
              Scan evidence ledger
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Sanitized captures and header excerpts retained from this run. Sensitive credentials appear as [REDACTED].
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={exportManifest} disabled={visible.length === 0}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export JSON manifest
          </Button>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
      </div>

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
        aria-label="Scan evidence category filter"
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
          title="No evidence artifacts recorded for this scan filter"
          description="No findings: review coverage; do not infer absence of risk."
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
                          className="min-h-[36px] w-full text-left block hover:text-accent transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-sm"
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
            <div className="lg:col-span-5 rounded-lg bg-elevated border border-subtle p-5 space-y-4">
              <div>
                <div className="font-mono text-xs text-ink-muted uppercase tracking-wider">
                  {selected.rule_id}
                </div>
                <h2 className="text-base font-semibold text-ink-primary mt-0.5">{selected.title}</h2>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">{selected.description}</p>
              </div>

              {loadingOcc && !selectedOccurrences ? (
                <TableRowsSkeleton rows={2} />
              ) : selectedOccurrences && selectedOccurrences.length > 0 ? (
                <div className="space-y-3">
                  {selectedOccurrences.map((occ) => {
                    const art = artifactsByOcc[occ.id];
                    return (
                      <div key={occ.id} className="space-y-1.5">
                        <CopyEvidenceBlock
                          label={`Sanitized evidence · ${occ.location || occ.target_url}`}
                          data={occ.evidence_summary}
                        />
                        {art && (
                          <div className="text-[11px] font-mono text-ink-muted break-all">
                            SHA-256: {art.sha256} · {art.size_bytes} B · {art.redaction_state}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <CopyEvidenceBlock
                  label={`Sanitized observation · ${selected.affected_asset}`}
                  data={{
                    rule_id: selected.rule_id,
                    affected_asset: selected.affected_asset,
                    description: selected.description,
                  }}
                />
              )}

              <div className="text-right">
                <Link
                  href={`/dashboard/findings/${selected.id}`}
                  className="inline-flex min-h-[44px] sm:min-h-[28px] items-center text-xs font-medium text-accent hover:underline"
                >
                  Open full finding record →
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
