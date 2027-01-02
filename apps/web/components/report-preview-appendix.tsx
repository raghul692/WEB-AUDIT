"use client";

import React from "react";
import { FileCheck2, Link2, Trash2 } from "lucide-react";
import { AUDIT_ENGINES } from "@/lib/engines";
import { CATEGORY_WEIGHTS, CURRENT_FORMULA_VERSION } from "@/lib/scoring";
import { formatDateUtc } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";

export interface LiveShareLinkRecord {
  readonly id: string;
  readonly report_id: string;
  readonly has_passphrase: boolean;
  readonly max_downloads: number | null;
  readonly download_count: number;
  readonly expires_at: string;
  readonly revoked_at: string | null;
  readonly created_at: string;
}

export interface ReportPreviewAppendixProps {
  readonly scanId: string;
  readonly score: number | null;
  readonly coveragePct: number | null;
  readonly formulaVersion?: string;
  readonly latestVersion?: number | null;
  readonly mode?: string;
  readonly shareLinks?: readonly LiveShareLinkRecord[];
  readonly loadingLinks?: boolean;
  readonly revokingLinkId?: string | null;
  readonly onRevokeShareLink?: (reportId: string, linkId: string) => void;
}

function shareLinkStateLabel(link: LiveShareLinkRecord): { text: string; active: boolean } {
  if (link.revoked_at) return { text: "Revoked", active: false };
  if (new Date(link.expires_at).getTime() < Date.now()) return { text: "Expired", active: false };
  if (link.max_downloads !== null && link.download_count >= link.max_downloads) {
    return { text: "Download limit reached", active: false };
  }
  return { text: `Expires ${formatDateUtc(link.expires_at)}`, active: true };
}

export function ReportPreviewAppendix({
  scanId,
  score,
  coveragePct,
  formulaVersion = CURRENT_FORMULA_VERSION,
  latestVersion = null,
  mode = "public",
  shareLinks = [],
  loadingLinks = false,
  revokingLinkId = null,
  onRevokeShareLink,
}: ReportPreviewAppendixProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="section-label">Report Dossier Structure</div>
            <h2 className="text-base font-semibold text-ink-primary mt-0.5">
              Website Audit Dossier ({scanId.slice(0, 8)})
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {typeof latestVersion === "number" && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-tag bg-status-verified-bg border border-status-verified-border text-xs font-mono text-status-verified-fg tabular-nums">
                Latest v{latestVersion}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-tag bg-elevated border border-subtle text-xs font-mono text-ink-secondary">
              <FileCheck2 className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              Formula {formulaVersion}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">1. Cover &amp; Dual Hero KPIs</div>
            <p className="text-ink-muted tabular-nums">
              Measured Score:{" "}
              <strong className="text-ink-primary">
                {typeof score === "number" ? `${Math.round(score)}/100` : "Not scored"}
              </strong>{" "}
              · Coverage:{" "}
              <strong className="text-ink-primary">
                {typeof coveragePct === "number" ? `${coveragePct.toFixed(1)}%` : "N/A"}
              </strong>
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">2. Exec Summary &amp; Telemetry</div>
            <p className="text-ink-muted">
              Severity distribution bar, Category Scorecard, Chromium Lab PerformanceObserver CWV, and offline axe-core counts.
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">3. Scope &amp; Engine Matrix</div>
            <p className="text-ink-muted">
              Mode: {mode.replace(/_/g, " ")} · Wrapped scope hash · {AUDIT_ENGINES.length} canonical engine tracks with Not tested honesty.
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">4. Findings &amp; Remediation Cards</div>
            <p className="text-ink-muted">
              Full wrapped index &amp; KeepTogether remediation cards with sanitized evidence (Public, Source, Runtime, DB meta).
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">5. Appendices A–C</div>
            <p className="text-ink-muted">
              Formula v{formulaVersion} definitions, honest scope limitations, and X-Report-SHA256 verification ledger.
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">6. Category Weights</div>
            <p className="text-ink-muted">
              {CATEGORY_WEIGHTS.map((c) => `${c.label} ${c.weightPct}%`).join(" · ")}
            </p>
          </div>
        </div>

        <div className="rounded-control bg-code border border-subtle p-4 space-y-1.5 text-xs text-ink-secondary">
          <div className="font-semibold text-ink-primary">Honest Language Guard</div>
          <p>
            Reports reflect sampled evidence collected under bounded execution limits and never claim
            &ldquo;100% secure&rdquo;, &ldquo;zero vulnerabilities&rdquo;, &ldquo;WCAG certified&rdquo;,
            or &ldquo;guaranteed fix&rdquo;.
          </p>
        </div>
      </section>

      <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-3 print:hidden">
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-accent" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink-primary">Guest Share Links</h3>
        </div>
        {loadingLinks ? (
          <p className="text-xs text-ink-muted">Loading share links…</p>
        ) : shareLinks.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No guest share links have been created for this scan report yet.
          </p>
        ) : (
          <div className="divide-y divide-subtle text-xs">
            {shareLinks.map((sh) => {
              const state = shareLinkStateLabel(sh);
              return (
                <div key={sh.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-ink-primary">
                      link-{sh.id.slice(0, 8)} {sh.has_passphrase ? "· Passphrase protected" : "· Token only"}
                    </div>
                    <div className="text-ink-muted tabular-nums">
                      {state.text} · {sh.download_count}
                      {sh.max_downloads ? ` / ${sh.max_downloads}` : ""} downloads
                    </div>
                  </div>
                  {onRevokeShareLink && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!state.active}
                      loading={revokingLinkId === sh.id}
                      onClick={() => onRevokeShareLink(sh.report_id, sh.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {sh.revoked_at ? "Revoked" : state.active ? "Revoke" : state.text}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
