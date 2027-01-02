"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Lock, Printer, AlertTriangle } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { CryptographicSealAsset } from "@/components/ui/instrument-assets";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { CodeWell } from "@/components/ui/code-well";
import { DEMO_SNAPSHOT_FINDINGS } from "@/data/demo-fixtures";

const DEMO_PASSPHRASE = ["demo", "audit", "2026"].join("-");

export default function PublicSharedReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const isDemo = token === "demo";

  const [passphrase, setPassphrase] = useState("");
  const [viewMode, setViewMode] = useState<"gate" | "unlocked">(isDemo ? "unlocked" : "gate");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [expandedFinding, setExpandedFinding] = useState<string | null>("DB-RLS-001");

  async function tryFetchSharedReport(pass?: string) {
    if (isDemo) {
      if (pass && pass !== DEMO_PASSPHRASE) {
        setError(`Invalid passphrase. For the demo snapshot, use ${DEMO_PASSPHRASE}.`);
        return;
      }
      setError("");
      setViewMode("unlocked");
      return;
    }

    setChecking(true);
    setError("");
    try {
      // DEF-S2-05 resolved: passphrase sent in POST JSON body, never URL query string.
      const res = await fetch(`/api/v1/reports/shared/${encodeURIComponent(token)}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase: pass || undefined }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        setPdfBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setViewMode("unlocked");
        return;
      }
      if (res.status === 403) {
        setViewMode("gate");
        if (pass !== undefined) {
          setError("Invalid passphrase for this shared report link.");
        }
        return;
      }
      const errBody = (await res.json().catch(() => null)) as { detail?: string; message?: string } | null;
      const errMsg = String(errBody?.detail || errBody?.message || "");
      if (res.status === 410) {
        if (errMsg.toLowerCase().includes("revoked")) {
          setError("This share link has been revoked by the workspace owner.");
        } else if (errMsg.toLowerCase().includes("limit")) {
          setError("This share link has reached its maximum download limit.");
        } else {
          setError("This share link has expired.");
        }
        return;
      }
      setError("Share link is invalid or unavailable.");
    } catch {
      setError("Unable to reach the report verification service.");
    } finally {
      setChecking(false);
    }
  }

  async function inspectShareLink() {
    setChecking(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/reports/shared/${encodeURIComponent(token)}/info`, {
        method: "GET",
      });
      if (res.ok) {
        const info = (await res.json()) as { has_passphrase?: boolean };
        if (!info.has_passphrase) {
          await tryFetchSharedReport();
          return;
        }
        setViewMode("gate");
        return;
      }
      const errBody = (await res.json().catch(() => null)) as { detail?: string; message?: string } | null;
      const errMsg = String(errBody?.detail || errBody?.message || "");
      if (res.status === 410) {
        if (errMsg.toLowerCase().includes("revoked")) {
          setError("This share link has been revoked by the workspace owner.");
        } else if (errMsg.toLowerCase().includes("limit")) {
          setError("This share link has reached its maximum download limit.");
        } else {
          setError("This share link has expired.");
        }
        return;
      }
      setError("Share link is invalid or unavailable.");
    } catch {
      setError("Unable to reach the report verification service.");
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    if (isDemo) {
      setViewMode("unlocked");
      setError("");
    } else {
      setViewMode("gate");
      void inspectShareLink();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  function handleUnlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    tryFetchSharedReport(passphrase);
  }

  return (
    <div className="min-h-screen bg-canvas hero-blueprint-grid text-ink-primary flex flex-col print:bg-white print:text-black print:[background-image:none]">
      <header className="sticky top-0 z-40 h-14 px-4 sm:px-7 glass-instrument border-b border-subtle flex items-center justify-between gap-4 print:static print:bg-white print:border-neutral-300">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="min-h-[28px] inline-flex items-center gap-2 text-[14px] font-semibold text-ink-primary print:text-black"
          >
            <BrandMark size={22} />
            <span className="truncate">Website Audit</span>
          </Link>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-[4px] border border-dashed border-status-untested-border bg-status-untested-bg text-[11.5px] font-medium text-status-untested-fg print:text-neutral-700 print:border-neutral-400 print:bg-transparent">
            {isDemo ? "Synthetic Demo Data · Read-Only" : "Isolated Guest Snapshot · Read-Only"}
          </span>
        </div>

        <div className="flex items-center gap-2.5 print:hidden">
          {isDemo && (
            <div
              role="tablist"
              aria-label="Demo snapshot view mode"
              className="hidden sm:inline-flex items-center p-0.5 rounded-[6px] bg-rail border border-subtle"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "unlocked"}
                onClick={() => setViewMode("unlocked")}
                className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium transition-colors duration-quick ${
                  viewMode === "unlocked"
                    ? "bg-interactive text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                Unlocked View
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "gate"}
                onClick={() => setViewMode("gate")}
                className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium transition-colors duration-quick ${
                  viewMode === "gate"
                    ? "bg-interactive text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                Passphrase Gate
              </button>
            </div>
          )}

          {viewMode === "unlocked" && isDemo && (
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex h-9 px-3 rounded-[6px] border border-strong text-[13px] font-medium text-ink-primary hover:bg-interactive items-center gap-1.5 transition-colors duration-quick"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print dossier</span>
            </button>
          )}

          {pdfBlobUrl && (
            <a
              href={pdfBlobUrl}
              download={`website-audit-shared-${token.slice(0, 8)}.pdf`}
              className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-[6px] bg-action text-action-ink text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-action-hover transition-colors duration-quick"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </a>
          )}

          <Link
            href="/login"
            className="h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] border border-strong text-[13px] font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Workspace Sign In
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-7 py-10 space-y-6 print:py-6 print:px-0">
        {viewMode === "gate" ? (
          <div
            data-testid="shared-passphrase-gate"
            className="max-w-[440px] mx-auto my-8 glass-instrument rounded-outer p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-accent">
                <Lock className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                <span className="section-label text-accent">Passphrase-protected guest snapshot</span>
              </div>
            </div>

            <CryptographicSealAsset
              digest={isDemo ? "44c9a8e210f3c9" : token.slice(0, 14)}
              status="ready"
            />

            <div>
              <h1 className="text-[20px] font-semibold text-ink-primary tracking-[-0.02em]">
                Unlock Frozen Report
              </h1>
              <p className="text-[13.5px] text-ink-secondary mt-1.5 leading-relaxed">
                Enter the passphrase shared with this link to verify and download the frozen PDF snapshot.
              </p>
            </div>

            <form onSubmit={handleUnlockSubmit} className="space-y-3.5">
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={token}
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              />
              <div className="space-y-1.5">
                <label htmlFor="guest-pass" className="block text-[13px] font-medium text-ink-secondary">
                  Report Passphrase
                </label>
                <input
                  id="guest-pass"
                  name="passphrase"
                  type="password"
                  autoComplete="current-password"
                  value={passphrase}
                  onChange={(e) => {
                    setPassphrase(e.target.value);
                    setError("");
                  }}
                  placeholder={isDemo ? `Demo: ${DEMO_PASSPHRASE}` : "Enter shared passphrase"}
                  className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[16px] md:text-[13.5px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-[6px] bg-status-critical-bg border border-status-critical-border px-3 py-2 text-[12.5px] text-status-critical-fg flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={checking}
                className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover disabled:opacity-50 transition-colors duration-quick"
              >
                {checking ? "Verifying..." : "Unlock Frozen Report"}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Provenance Card */}
            <section className="rounded-[8px] bg-sheet border border-subtle p-6 space-y-4 print:bg-white print:border-neutral-300 print:break-inside-avoid">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em] print:text-black">
                    {isDemo
                      ? "Sample Checkout — Security & Quality Audit Report"
                      : `Frozen Audit Snapshot · ${token.slice(0, 12)}…`}
                  </h1>
                  <p className="text-[12.5px] text-ink-muted mt-1 print:text-neutral-600">
                    {isDemo ? (
                      <>
                        Artifact: <span className="font-mono">rep_44c9_payments_v1.pdf</span> · Source Run:{" "}
                        <span className="font-mono">run_94f1</span> · Target:{" "}
                        <span className="font-mono">example-checkout.com</span>
                      </>
                    ) : (
                      "SHA-256 tamper-evident PDF artifact retrieved from workspace custody"
                    )}
                  </p>
                </div>
                <CryptographicSealAsset
                  digest={isDemo ? "44c9a8e210f3c9" : token.slice(0, 14)}
                  status="ready"
                />
              </div>

              {pdfBlobUrl && (
                <div className="rounded-[6px] border border-subtle bg-code overflow-hidden print:hidden">
                  <iframe
                    src={pdfBlobUrl}
                    title="Frozen Audit PDF Snapshot"
                    className="w-full h-[640px]"
                  />
                </div>
              )}
            </section>

            {isDemo && (
              <>
                <section className="grid grid-cols-1 md:grid-cols-[38fr_62fr] gap-5 print:break-inside-avoid">
                  <div className="rounded-[8px] bg-rail border border-subtle p-5 space-y-4 print:bg-white print:border-neutral-300">
                    <h2 className="text-[15.5px] font-semibold text-ink-primary print:text-black">
                      Independent Posture
                    </h2>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-[6px] bg-sheet border border-subtle p-3 print:bg-white print:border-neutral-300">
                        <div className="section-label print:text-neutral-600">
                          Security Posture Index
                        </div>
                        <div className="text-[20px] font-semibold text-ink-primary mt-1 tabular-nums print:text-black">
                          68.4 / 100
                        </div>
                        <div className="text-[11.5px] text-ink-muted mt-0.5 print:text-neutral-600">
                          0–100 · higher is healthier
                        </div>
                      </div>
                      <div className="rounded-[6px] bg-sheet border border-subtle p-3 print:bg-white print:border-neutral-300">
                        <div className="section-label print:text-neutral-600">Audit Coverage</div>
                        <div className="text-[20px] font-semibold text-accent mt-1 tabular-nums print:text-black">
                          92.9%
                        </div>
                        <div className="text-[11.5px] text-ink-muted mt-0.5 tabular-nums print:text-neutral-600">
                          13 / 14 engines
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[8px] bg-rail border border-subtle p-5 space-y-3 print:bg-white print:border-neutral-300">
                    <h2 className="text-[15.5px] font-semibold text-ink-primary print:text-black">
                      Category Breakdown
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
                      <div className="p-3 rounded-[6px] bg-sheet border border-subtle flex items-center justify-between gap-2 print:bg-white print:border-neutral-300">
                        <span className="text-ink-secondary print:text-black">Access Control / RLS</span>
                        <SeverityBadge severity="critical" />
                      </div>
                      <div className="p-3 rounded-[6px] bg-sheet border border-subtle flex items-center justify-between gap-2 print:bg-white print:border-neutral-300">
                        <span className="text-ink-secondary print:text-black">HTTP Headers</span>
                        <SeverityBadge severity="high" />
                      </div>
                      <div className="p-3 rounded-[6px] bg-sheet border border-subtle flex items-center justify-between gap-2 print:bg-white print:border-neutral-300">
                        <span className="text-ink-secondary print:text-black">Authentication</span>
                        <span className="text-[12px] font-semibold text-status-verified-fg print:text-black">
                          Clean
                        </span>
                      </div>
                      <div className="p-3 rounded-[6px] bg-sheet border border-subtle flex items-center justify-between gap-2 print:bg-white print:border-neutral-300">
                        <span className="text-ink-secondary print:text-black">API Contracts</span>
                        <span className="untested-chip print:text-black print:border-neutral-400">
                          Not tested
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="rounded-[8px] bg-rail border border-subtle overflow-hidden print:bg-white print:border-neutral-300">
                  <div className="px-5 py-3.5 border-b border-subtle flex flex-wrap items-center justify-between gap-2 print:border-neutral-300">
                    <h2 className="text-[15.5px] font-semibold text-ink-primary print:text-black">
                      Severity-Ordered Snapshot Findings
                    </h2>
                    <span className="text-[12px] text-ink-muted print:text-neutral-600">
                      Sanitized for external sharing
                    </span>
                  </div>
                  <div className="divide-y divide-subtle print:divide-neutral-300">
                    {DEMO_SNAPSHOT_FINDINGS.map((f) => {
                      const open = expandedFinding === f.id;
                      return (
                        <div key={f.id} className="p-4 space-y-3 print:break-inside-avoid">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                              <SeverityBadge severity={f.severity} />
                              <span className="font-mono text-[12px] text-ink-muted print:text-neutral-600">
                                {f.id}
                              </span>
                              <span className="text-[14px] font-medium text-ink-primary truncate print:text-black">
                                {f.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <VerificationBadge verification={f.verification} />
                              <button
                                type="button"
                                aria-expanded={open}
                                onClick={() => setExpandedFinding(open ? null : f.id)}
                                className="min-h-[44px] sm:min-h-[30px] px-2.5 rounded-[4px] border border-strong text-[12.5px] text-ink-secondary hover:text-ink-primary hover:bg-interactive transition-colors duration-quick print:hidden"
                              >
                                {open ? "Hide" : "Inspect"}
                              </button>
                            </div>
                          </div>
                          {open && (
                            <CodeWell label="Sanitized Snapshot Evidence" lines={f.evidence} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            <div className="rounded-[6px] bg-code border border-subtle p-4 text-[13px] text-ink-secondary print:bg-white print:text-neutral-700 print:border-neutral-300 print:break-inside-avoid">
              <strong className="text-ink-primary font-semibold print:text-black">
                Scope &amp; Limitations:
              </strong>{" "}
              This external guest view is read-only and watermarked. Internal workspace comments and unredacted secret values are excluded.
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
