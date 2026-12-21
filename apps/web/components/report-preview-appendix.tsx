"use client";

import React, { useState } from "react";
import { FileCheck2, Palette, Trash2 } from "lucide-react";
import { AUDIT_ENGINES } from "@/lib/engines";
import { CATEGORY_WEIGHTS, CURRENT_FORMULA_VERSION } from "@/lib/scoring";
import { PreviewBanner } from "@/components/preview-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ActiveSharePreview {
  readonly id: string;
  readonly label: string;
  readonly ttl: string;
  readonly downloads: string;
  readonly revoked: boolean;
}

export interface ReportPreviewAppendixProps {
  readonly scanId: string;
  readonly score: number | null;
  readonly coveragePct: number | null;
  readonly mode?: string;
}

export function ReportPreviewAppendix({
  scanId,
  score,
  coveragePct,
  mode = "public",
}: ReportPreviewAppendixProps) {
  const [agencyName, setAgencyName] = useState("Website Audit Instrument");
  const [brandColor, setBrandColor] = useState("#E2944B");
  const [includeAppendices, setIncludeAppendices] = useState(true);
  const [shares, setShares] = useState<readonly ActiveSharePreview[]>([
    { id: "sh-1", label: "share-771b…a91e", ttl: "24h remaining", downloads: "1 / 5", revoked: false },
    { id: "sh-2", label: "share-302d…44cb", ttl: "5d remaining", downloads: "0 / 5", revoked: false },
  ]);

  function revokeShare(id: string) {
    setShares((prev) => prev.map((s) => (s.id === id ? { ...s, revoked: true } : s)));
  }

  return (
    <div className="space-y-6">
      <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="section-label">Appendix C · Structured Report Preview</div>
            <h2 className="text-base font-semibold text-ink-primary mt-0.5">
              {agencyName || "Website Audit"} — Audit Dossier ({scanId.slice(0, 8)})
            </h2>
          </div>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-tag bg-elevated border border-subtle text-xs font-mono text-ink-secondary"
            style={{ borderLeftColor: brandColor, borderLeftWidth: 3 }}
          >
            <FileCheck2 className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            Formula {CURRENT_FORMULA_VERSION}
          </span>
        </div>

        <PreviewBanner message="Preview mode · structured dossier preview and Agency branding stay in this session until backend PDF rendering options are connected." />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">1. Cover &amp; Exec Summary</div>
            <p className="text-ink-muted tabular-nums">
              Security Posture Index: <strong className="text-ink-primary">{typeof score === "number" ? `${score}/100` : "N/A"}</strong> · Coverage:{" "}
              <strong className="text-ink-primary">{typeof coveragePct === "number" ? `${coveragePct}%` : "N/A"}</strong>
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">2. Scope &amp; Authorization Record</div>
            <p className="text-ink-muted">
              Mode: {mode.replace(/_/g, " ")} · Unchecked explicit consent recorded · SSRF egress blocks enforced.
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">3. Coverage &amp; Engine Versions</div>
            <p className="text-ink-muted">
              {AUDIT_ENGINES.length} canonical engine definitions tracked with pinned versions and skipped/N/A honesty.
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">4. Category Outcomes (Proposed Weights)</div>
            <p className="text-ink-muted">
              {CATEGORY_WEIGHTS.map((c) => `${c.label} ${c.weightPct}%`).join(" · ")}
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">5. Findings &amp; Asset Inventory</div>
            <p className="text-ink-muted">
              Redacted evidence separating Public observation, Source review, Runtime/authenticated, and DB metadata.
            </p>
          </div>
          <div className="rounded-control bg-elevated border border-subtle p-3.5 space-y-1">
            <div className="font-semibold text-ink-primary">6. Appendices &amp; Honest Limitations</div>
            <p className="text-ink-muted">
              {includeAppendices ? "Included: Appendix C structure & Appendix D limitations." : "Excluded from custom export draft."}
            </p>
          </div>
        </div>

        <div className="rounded-control bg-code border border-subtle p-4 space-y-1.5 text-xs text-ink-secondary">
          <div className="font-semibold text-ink-primary">Appendix D · Mandatory Honest Language Guard</div>
          <p>
            This report intentionally never claims &ldquo;100% secure&rdquo;, &ldquo;zero vulnerabilities&rdquo;, &ldquo;WCAG certified&rdquo;, &ldquo;security certificate&rdquo;, or &ldquo;guaranteed fix&rdquo;. Findings reflect sampled evidence collected under bounded execution limits.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 print:hidden">
        <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-accent" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-ink-primary">Agency Branded Export Builder</h3>
          </div>
          <Input label="Display / agency name" value={agencyName} onChange={(e) => setAgencyName(e.target.value)} />
          <div className="flex items-end gap-3">
            <Input label="Cover accent hex" value={brandColor} onChange={(e) => setBrandColor(e.target.value)} className="font-mono" />
            <label className="flex items-center gap-2 pb-2 text-xs text-ink-secondary cursor-pointer min-h-[36px]">
              <input type="checkbox" checked={includeAppendices} onChange={(e) => setIncludeAppendices(e.target.checked)} />
              <span>Include Appendices</span>
            </label>
          </div>
        </section>

        <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-3">
          <h3 className="text-sm font-semibold text-ink-primary">Active Guest Share Links (Preview)</h3>
          <div className="divide-y divide-subtle text-xs">
            {shares.map((sh) => (
              <div key={sh.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-ink-primary">{sh.label}</div>
                  <div className="text-ink-muted">
                    {sh.revoked ? "Revoked in session" : `${sh.ttl} · ${sh.downloads} downloads`}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sh.revoked}
                  onClick={() => revokeShare(sh.id)}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {sh.revoked ? "Revoked" : "Revoke"}
                </Button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
