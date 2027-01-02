"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Check, Copy, Download, ExternalLink, FileText, Link2, Share2, Trash2 } from "lucide-react";
import { apiJson, apiRequest } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { downloadBlobSafe } from "@/lib/download";
import { buildScanSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { CryptographicSealAsset } from "@/components/ui/instrument-assets";
import { RadioGroup } from "@/components/ui/radio-group";
import { CodeWell } from "@/components/ui/code-well";
import { DirectorySkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportPreviewAppendix } from "@/components/report-preview-appendix";

interface ReportItem {
  id: string;
  scan_run_id: string;
  format: string;
  version: number;
  sha256: string;
  status: string;
  generated_at: string;
}

interface ShareLinkItem {
  id: string;
  report_id: string;
  has_passphrase: boolean;
  max_downloads: number | null;
  download_count: number;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

function getShareLinkStatus(link: ShareLinkItem): { label: string; className: string; active: boolean } {
  if (link.revoked_at) {
    return {
      label: "Revoked",
      className: "bg-status-critical-bg border-status-critical-border text-status-critical-fg",
      active: false,
    };
  }
  if (new Date(link.expires_at).getTime() < Date.now()) {
    return {
      label: "Expired",
      className: "bg-elevated border-strong text-ink-muted",
      active: false,
    };
  }
  if (link.max_downloads !== null && link.download_count >= link.max_downloads) {
    return {
      label: "Limit reached",
      className: "bg-elevated border-strong text-ink-secondary",
      active: false,
    };
  }
  return {
    label: "Active",
    className: "bg-status-verified-bg border-status-verified-border text-status-verified-fg",
    active: true,
  };
}

interface ScanStatus {
  id: string;
  mode: string;
  coverage_pct: number | null;
  risk_score: number | null;
  formula_version?: string;
}

const TTL_OPTIONS = [
  { value: "24" as const, label: "24h" },
  { value: "48" as const, label: "48h" },
  { value: "168" as const, label: "7d" },
];

function reportStatusBadgeClass(status: string): string {
  const s = status.toLowerCase();
  if (s === "ready") return "bg-status-verified-bg border-status-verified-border text-status-verified-fg";
  if (s === "generating" || s === "pending") return "bg-accent-soft border-accent-border text-accent";
  if (s === "failed") return "bg-status-critical-bg border-status-critical-border text-status-critical-fg";
  return "bg-elevated border-strong text-ink-secondary";
}

export default function ScanReportPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;

  const [scan, setScan] = useState<ScanStatus | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [liveShareLinks, setLiveShareLinks] = useState<ShareLinkItem[]>([]);
  const [loadingLiveLinks, setLoadingLiveLinks] = useState(false);
  const [shareModalReportId, setShareModalReportId] = useState<string | null>(null);
  const [expiresHours, setExpiresHours] = useState<"24" | "48" | "168">("24");
  const [activeShareTtl, setActiveShareTtl] = useState("24h");
  const [passphrase, setPassphrase] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [guestViewerPath, setGuestViewerPath] = useState("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [creatingShare, setCreatingShare] = useState(false);
  const [manageLinksReportId, setManageLinksReportId] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<ShareLinkItem[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [revokingLinkId, setRevokingLinkId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [generatedNotice, setGeneratedNotice] = useState<string>("");
  const [error, setError] = useState("");

  const loadReportData = useCallback(async () => {
    setLoading(true);
    const [scanResult, repsResult] = await Promise.allSettled([
      apiJson<ScanStatus>(`/api/v1/scans/${scanId}/status`),
      apiJson<unknown>(`/api/v1/reports?scan_id=${scanId}`),
    ]);

    if (scanResult.status === "fulfilled") {
      setScan(scanResult.value);
    }
    if (repsResult.status === "fulfilled") {
      try {
        const repList = normalizeList<ReportItem>(repsResult.value);
        setReports(repList);
        setSyncedAt(new Date().toISOString());
        setHasLoadedOnce(true);
        setError("");
        if (repList.length > 0) {
          setLoadingLiveLinks(true);
          const linkResults = await Promise.allSettled(
            repList.map((r) => apiJson<unknown>(`/api/v1/reports/${r.id}/share-links`))
          );
          const combined: ShareLinkItem[] = [];
          for (const lr of linkResults) {
            if (lr.status === "fulfilled") {
              combined.push(...normalizeList<ShareLinkItem>(lr.value));
            }
          }
          setLiveShareLinks(combined);
          setLoadingLiveLinks(false);
        } else {
          setLiveShareLinks([]);
        }
      } catch (normErr) {
        setError(normErr instanceof Error ? normErr.message : "Failed to parse report list");
      }
    } else {
      const reason = repsResult.reason;
      setError(reason instanceof Error ? reason.message : "Failed to load scan report");
    }
    setLoading(false);
  }, [scanId]);

  useEffect(() => {
    void loadReportData();
  }, [loadReportData]);

  async function handleGeneratePdf() {
    setGenerating(true);
    setError("");
    setGeneratedNotice("");
    try {
      const created = await apiJson<{ id: string; version: number; status: string; sha256: string }>(
        `/api/v1/scans/${scanId}/reports`,
        { method: "POST" }
      );
      if (created?.version) {
        const digestHint = created.sha256 ? ` · SHA-256 ${created.sha256.slice(0, 14)}…` : "";
        setGeneratedNotice(`Frozen Report v${created.version} generated (${created.status}${digestHint}).`);
      }
      await loadReportData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF generation failed");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownloadPdf(report: ReportItem) {
    setDownloadingId(report.id);
    setError("");
    try {
      const res = await apiRequest(`/api/v1/reports/${report.id}/download`);
      if (!res.ok) {
        throw new Error(`PDF download failed (HTTP ${res.status}).`);
      }
      const blob = await res.blob();
      downloadBlobSafe(blob, `scan-${scanId.slice(0, 8)}-report-v${report.version}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download frozen PDF");
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleCreateShareLink(e: React.FormEvent) {
    e.preventDefault();
    if (!shareModalReportId) return;
    setError("");
    setCreatingShare(true);
    try {
      const res = await apiJson<{ share_url: string }>(
        `/api/v1/reports/${shareModalReportId}/share-links`,
        {
          method: "POST",
          body: JSON.stringify({
            expires_hours: Number(expiresHours),
            max_downloads: 5,
            passphrase: passphrase.trim() || undefined,
          }),
        }
      );
      setActiveShareTtl(TTL_OPTIONS.find((o) => o.value === expiresHours)?.label || `${expiresHours}h`);
      setShareUrl(res.share_url);
      const token = res.share_url.split("/").pop() || "";
      setGuestViewerPath(token ? `/shared/${token}` : "");
      setShareModalReportId(null);
      setPassphrase("");
      await loadReportData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share link creation failed");
    } finally {
      setCreatingShare(false);
    }
  }

  async function handleCopyShare() {
    const targetPath = guestViewerPath || shareUrl;
    const full = `${window.location.origin}${targetPath}`;
    const result = await copyTextSafe(full);
    setCopyStatus(result.ok ? "copied" : "error");
    setTimeout(() => setCopyStatus("idle"), 2000);
  }

  async function openManageLinks(reportId: string) {
    setManageLinksReportId(reportId);
    setLoadingLinks(true);
    setError("");
    try {
      const data = await apiJson<unknown>(`/api/v1/reports/${reportId}/share-links`);
      setShareLinks(normalizeList<ShareLinkItem>(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load share links");
      setShareLinks([]);
    } finally {
      setLoadingLinks(false);
    }
  }

  async function handleRevokeShareLink(reportId: string, linkId: string) {
    setRevokingLinkId(linkId);
    setError("");
    try {
      await apiJson(`/api/v1/reports/${reportId}/share-links/${linkId}`, { method: "DELETE" });
      const nowIso = new Date().toISOString();
      setShareLinks((prev) => prev.map((l) => (l.id === linkId ? { ...l, revoked_at: nowIso } : l)));
      setLiveShareLinks((prev) => prev.map((l) => (l.id === linkId ? { ...l, revoked_at: nowIso } : l)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke share link");
    } finally {
      setRevokingLinkId(null);
    }
  }

  const subnav = buildScanSubnav(scanId);
  const sortedReports = [...reports].sort((a, b) => (b.version || 0) - (a.version || 0));
  const latestVersion = sortedReports.length > 0 ? sortedReports[0].version : null;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          backHref={`/dashboard/scan/${scanId}`}
          backLabel={`Scan ${scanId.slice(0, 8)}`}
          title="Scan report & share links"
          badge={scan?.mode ? scan.mode.toUpperCase() : undefined}
          subtitle="Immutable SHA-256 checksummed PDF snapshots with signed evidence summaries and honest coverage caveats."
          syncedAt={syncedAt ?? undefined}
          refreshing={loading && hasLoadedOnce}
          onRefresh={loadReportData}
          actions={
            <Button size="sm" loading={generating} onClick={handleGeneratePdf} className="print:hidden">
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              Generate Frozen PDF
            </Button>
          }
        />

        <div className="print:hidden">
          <ContextSubnav items={subnav} ariaLabel="Scan navigation" />
        </div>
      </div>

      {generatedNotice && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg print:hidden"
        >
          {generatedNotice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadReportData}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      {shareUrl && (
        <div className="panel-machined rounded-outer border border-status-verified-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="text-xs text-ink-secondary">
            <span className="text-status-verified-fg font-semibold">
              Share link active ({activeShareTtl} · max 5 downloads):
            </span>{" "}
            <code className="font-mono text-ink-primary ml-1 break-all">{guestViewerPath || shareUrl}</code>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {guestViewerPath && (
              <Link
                href={guestViewerPath}
                className="h-8 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-md border border-strong text-xs font-medium text-accent hover:bg-interactive inline-flex items-center gap-1 transition-colors duration-quick"
              >
                Open Guest View
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </Link>
            )}
            <Button size="sm" variant="outline" onClick={handleCopyShare}>
              {copyStatus === "copied" ? (
                <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copyStatus === "copied" ? "Copied" : copyStatus === "error" ? "Copy failed" : "Copy link"}
            </Button>
          </div>
        </div>
      )}

      {loading && !hasLoadedOnce ? (
        <DirectorySkeleton />
      ) : sortedReports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No frozen report snapshot yet for this scan"
          description="Generate a SHA-256 PDF report to freeze findings, coverage caveats, and checksum verification."
          action={
            <Button size="sm" loading={generating} onClick={handleGeneratePdf}>
              Generate Frozen PDF
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {sortedReports.map((r, index) => {
            const isReady = (r.status || "ready").toLowerCase() === "ready";
            const isLatest = index === 0;
            return (
              <div key={r.id} className="rounded-outer panel-machined border border-subtle p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink-primary tabular-nums">
                        Report v{r.version} · {r.format.toUpperCase()}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-xs font-medium ${reportStatusBadgeClass(
                          r.status || "ready"
                        )}`}
                      >
                        {r.status || "ready"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-xs font-medium ${
                          isLatest
                            ? "bg-accent-soft border-accent-border text-accent"
                            : "bg-elevated border-strong text-ink-muted"
                        }`}
                      >
                        {isLatest ? "Latest" : "Archived"}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      Generated {formatDateUtc(r.generated_at)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <Button
                      size="sm"
                      loading={downloadingId === r.id}
                      disabled={!isReady}
                      onClick={() => handleDownloadPdf(r)}
                      title={isReady ? "Download frozen PDF" : `PDF unavailable while report is ${r.status}`}
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download Frozen PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isReady}
                      onClick={() => setShareModalReportId(r.id)}
                      title={isReady ? "Create guest share link" : `Share disabled while status is ${r.status}`}
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Create Guest Share Link
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openManageLinks(r.id)}
                      title="Manage active and revoked share links"
                    >
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Share Links
                    </Button>
                  </div>
                </div>

                {r.sha256 && (
                  <div className="flex flex-col md:flex-row md:items-center gap-3">
                    <CryptographicSealAsset digest={r.sha256} status={r.status || "ready"} />
                    <div className="flex-1 min-w-0">
                      <CodeWell
                        label="Report integrity SHA-256"
                        lines={[{ text: r.sha256, variant: "default" }]}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ReportPreviewAppendix
        scanId={scanId}
        score={scan?.risk_score ?? null}
        coveragePct={scan?.coverage_pct ?? null}
        formulaVersion={scan?.formula_version}
        latestVersion={latestVersion}
        mode={scan?.mode}
        shareLinks={liveShareLinks}
        loadingLinks={loadingLiveLinks}
        revokingLinkId={revokingLinkId}
        onRevokeShareLink={handleRevokeShareLink}
      />

      <Modal
        open={Boolean(manageLinksReportId)}
        onClose={() => setManageLinksReportId(null)}
        title="Manage share links"
        description="Review active, expired, or revoked external guest links for this report."
        footer={
          <Button variant="outline" onClick={() => setManageLinksReportId(null)}>
            Close
          </Button>
        }
      >
        {loadingLinks ? (
          <p className="text-sm text-ink-secondary py-4">Loading share links…</p>
        ) : shareLinks.length === 0 ? (
          <p className="text-sm text-ink-secondary py-4">No share links created for this report yet.</p>
        ) : (
          <div className="divide-y divide-subtle">
            {shareLinks.map((link) => {
              const st = getShareLinkStatus(link);
              return (
                <div key={link.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-ink-primary">{link.id.slice(0, 8)}…</span>
                      <span className={`px-2 py-0.5 rounded border text-xs font-medium ${st.className}`}>
                        {st.label}
                      </span>
                      {link.has_passphrase && (
                        <span className="px-2 py-0.5 rounded border border-strong text-xs text-ink-secondary">
                          Passphrase
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      Downloads: {link.download_count}/{link.max_downloads ?? "∞"} · Expires {formatDateUtc(link.expires_at)}
                    </div>
                  </div>
                  {st.active && manageLinksReportId && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={revokingLinkId === link.id}
                      onClick={() => handleRevokeShareLink(manageLinksReportId, link.id)}
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      Revoke
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(shareModalReportId)}
        onClose={() => setShareModalReportId(null)}
        title="Create external guest share link"
        description="Generate a time-limited link (max 5 downloads) with optional passphrase protection."
        footer={
          <>
            <Button variant="outline" onClick={() => setShareModalReportId(null)}>
              Cancel
            </Button>
            <Button type="submit" form="share-link-form" loading={creatingShare}>
              Create share link
            </Button>
          </>
        }
      >
        <form id="share-link-form" onSubmit={handleCreateShareLink} className="space-y-3.5">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-secondary">Link expiry (TTL)</span>
            <RadioGroup
              ariaLabel="Guest link expiration"
              options={TTL_OPTIONS}
              value={expiresHours}
              onChange={setExpiresHours}
            />
          </div>
          <Input
            id="scan-share-passphrase"
            name="passphrase"
            label="Optional passphrase"
            type="password"
            autoComplete="new-password"
            placeholder="Leave empty for token-only link"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
