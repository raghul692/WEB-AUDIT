"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { apiJson, apiRequest } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { downloadBlobSafe } from "@/lib/download";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { MetricStrip, type MetricTileItem } from "@/components/ui/metric-strip";
import { CryptographicSealAsset } from "@/components/ui/instrument-assets";
import { RadioGroup } from "@/components/ui/radio-group";
import { DirectorySkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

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

const TTL_OPTIONS = [
  { hours: 24 as const, label: "24h" },
  { hours: 48 as const, label: "48h" },
  { hours: 168 as const, label: "7d" },
];

function reportStatusBadgeClass(status: string): string {
  const s = status.toLowerCase();
  if (s === "ready") return "bg-status-verified-bg border-status-verified-border text-status-verified-fg";
  if (s === "generating" || s === "pending") return "bg-accent-soft border-accent-border text-accent";
  if (s === "failed") return "bg-status-critical-bg border-status-critical-border text-status-critical-fg";
  return "bg-elevated border-strong text-ink-secondary";
}

export default function DashboardReportsPage() {
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [shareModalReportId, setShareModalReportId] = useState<string | null>(null);
  const [expiresHours, setExpiresHours] = useState<24 | 48 | 168>(24);
  const [activeShareTtl, setActiveShareTtl] = useState("24h");
  const [passphrase, setPassphrase] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [guestViewerPath, setGuestViewerPath] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [creatingShare, setCreatingShare] = useState(false);
  const [manageLinksReportId, setManageLinksReportId] = useState<string | null>(null);
  const [shareLinks, setShareLinks] = useState<ShareLinkItem[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [revokingLinkId, setRevokingLinkId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<unknown>("/api/v1/reports");
      setReports(normalizeList<ReportItem>(data));
      setSyncedAt(new Date().toISOString());
      setHasLoadedOnce(true);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  async function handleDownloadPdf(report: ReportItem) {
    setDownloadingId(report.id);
    setError("");
    try {
      const res = await apiRequest(`/api/v1/reports/${report.id}/download`);
      if (!res.ok) {
        throw new Error(`PDF download failed (HTTP ${res.status}).`);
      }
      const blob = await res.blob();
      downloadBlobSafe(blob, `report-${report.id.slice(0, 8)}-v${report.version}.pdf`);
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
            expires_hours: expiresHours,
            max_downloads: 5,
            passphrase: passphrase.trim() || undefined,
          }),
        }
      );
      const ttlLabel = TTL_OPTIONS.find((o) => o.hours === expiresHours)?.label || `${expiresHours}h`;
      setActiveShareTtl(ttlLabel);
      setShareUrl(res.share_url);
      const token = res.share_url.split("/").pop() || "";
      setGuestViewerPath(token ? `/shared/${token}` : "");
      setShareModalReportId(null);
      setPassphrase("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share link creation failed");
    } finally {
      setCreatingShare(false);
    }
  }

  async function handleCopyShare() {
    const targetPath = guestViewerPath || shareUrl;
    const full = `${window.location.origin}${targetPath}`;
    const res = await copyTextSafe(full);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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
      setShareLinks((prev) =>
        prev.map((l) => (l.id === linkId ? { ...l, revoked_at: new Date().toISOString() } : l))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke share link");
    } finally {
      setRevokingLinkId(null);
    }
  }

  const readyCount = useMemo(
    () => reports.filter((r) => (r.status || "ready").toLowerCase() === "ready").length,
    [reports]
  );
  const pendingCount = reports.length - readyCount;
  const latestReadyReport = useMemo(
    () => reports.find((r) => (r.status || "ready").toLowerCase() === "ready" && r.sha256) ?? reports[0],
    [reports]
  );

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.scan_run_id.toLowerCase().includes(q) ||
        (r.sha256 || "").toLowerCase().includes(q) ||
        (r.status || "ready").toLowerCase().includes(q)
    );
  }, [reports, search]);

  const metricItems: MetricTileItem[] = useMemo(
    () => [
      {
        label: "Frozen Snapshots",
        value: reports.length,
        hint: "immutable PDF artifacts",
        tone: "neutral",
        icon: <FileText className="w-4 h-4" aria-hidden="true" />,
      },
      {
        label: "Sealed & Ready",
        value: readyCount,
        hint: "checksummed & downloadable",
        tone: readyCount > 0 ? "verified" : "neutral",
        icon: <CheckCircle2 className="w-4 h-4" aria-hidden="true" />,
      },
      {
        label: "Generating / Pending",
        value: pendingCount,
        hint: "awaiting SHA-256 finalization",
        tone: pendingCount > 0 ? "accent" : "neutral",
        icon: <Clock className="w-4 h-4" aria-hidden="true" />,
      },
      {
        label: "Integrity Ledger",
        value: readyCount > 0 ? "SHA-256" : "Idle",
        hint: "deterministic custody active",
        tone: readyCount > 0 ? "verified" : "neutral",
        icon: <ShieldCheck className="w-4 h-4" aria-hidden="true" />,
      },
    ],
    [reports.length, readyCount, pendingCount]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Frozen audit snapshots, SHA-256 checksummed PDF exports, and revocable client share links."
        syncedAt={syncedAt ?? undefined}
        refreshing={loading && hasLoadedOnce}
        onRefresh={loadReports}
        actions={
          <Link
            href="/dashboard/scans"
            className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-md bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center transition-colors duration-quick print:hidden"
          >
            Generate from Scan →
          </Link>
        }
      />

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadReports}
            className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-status-critical-border text-xs font-medium hover:bg-status-critical-border/30 transition-colors duration-quick"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && reports.length > 0 && (
        <>
          <MetricStrip items={metricItems} ariaLabel="Report ledger metrics" columns={4} />

          <div className="glass-instrument rounded-inner p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
            <CryptographicSealAsset
              digest={latestReadyReport?.sha256}
              status={latestReadyReport?.status || "ready"}
            />
            <div className="relative w-full lg:w-72">
              <Search
                className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter reports"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter snapshot, scan ID, SHA-256..."
                className="w-full h-9 min-h-[44px] sm:min-h-[36px] pl-8 pr-3 rounded-md bg-canvas border border-strong text-xs text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
              />
            </div>
          </div>
        </>
      )}

      {shareUrl && (
        <div className="glass-instrument rounded-inner border border-status-verified-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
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
              {copied ? (
                <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>
      )}

      {loading && !hasLoadedOnce ? (
        <DirectorySkeleton />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No PDF reports generated yet"
          description="Completed scan runs build frozen SHA-256 PDF reports stored in object storage."
          action={
            <Link
              href="/dashboard/scans"
              className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
            >
              View Scan History
            </Link>
          }
        />
      ) : filteredReports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No reports match filter"
          description="Clear the search filter to inspect all frozen snapshots."
          action={
            <Button size="sm" variant="outline" onClick={() => setSearch("")}>
              Clear filter
            </Button>
          }
        />
      ) : (
        <div className="rounded-lg border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                <th className="py-2.5 px-4">Snapshot</th>
                <th className="py-2.5 px-4">Scan run</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Format</th>
                <th className="py-2.5 px-4">SHA-256</th>
                <th className="py-2.5 px-4">Created</th>
                <th className="py-2.5 px-4 text-right print:hidden">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {filteredReports.map((r) => {
                const isReady = (r.status || "ready").toLowerCase() === "ready";
                return (
                  <tr key={r.id} className="hover:bg-interactive/50 transition-colors duration-quick">
                    <td className="py-3 px-4 font-mono text-xs text-ink-primary whitespace-nowrap">
                      {r.id.slice(0, 8)}…
                    </td>
                    <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                      <Link
                        href={`/dashboard/scan/${r.scan_run_id}`}
                        className="min-h-[24px] inline-flex items-center text-accent hover:underline"
                      >
                        {r.scan_run_id.slice(0, 8)}…
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium capitalize ${reportStatusBadgeClass(
                          r.status || "ready"
                        )}`}
                      >
                        {r.status || "ready"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                      v{r.version} · {r.format.toUpperCase()}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-ink-muted whitespace-nowrap">
                      {r.sha256 ? `${r.sha256.slice(0, 14)}…` : "Pending"}
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                      {formatDateUtc(r.generated_at)}
                    </td>
                    <td className="py-3 px-4 text-right print:hidden">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        <Button
                          size="sm"
                          loading={downloadingId === r.id}
                          disabled={!isReady}
                          onClick={() => handleDownloadPdf(r)}
                          title={isReady ? "Download frozen PDF" : `PDF unavailable while report is ${r.status}`}
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          Download Frozen PDF
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!isReady}
                          onClick={() => setShareModalReportId(r.id)}
                          title={isReady ? "Create guest share link" : `Share disabled while status is ${r.status}`}
                        >
                          <Share2 className="w-3 h-3" aria-hidden="true" />
                          Create Guest Share Link
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openManageLinks(r.id)}
                          title="Manage active and revoked share links"
                        >
                          <Link2 className="w-3 h-3" aria-hidden="true" />
                          Share Links
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-ink-muted">
        Dossier print note: browser Print to PDF is intended for quick review only. Use the authenticated SHA-256 frozen PDF export for verifiable audit archives.
      </p>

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
              options={TTL_OPTIONS.map((o) => ({ value: String(o.hours), label: o.label }))}
              value={String(expiresHours)}
              onChange={(val) => setExpiresHours(Number(val) as 24 | 48 | 168)}
            />
          </div>
          <Input
            id="reports-share-passphrase"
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
