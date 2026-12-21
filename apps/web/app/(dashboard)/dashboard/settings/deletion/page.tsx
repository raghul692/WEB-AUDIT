"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, FileArchive, ShieldCheck } from "lucide-react";
import { DELETION_STAGES_PREVIEW } from "@/data/governance-preview";
import { PreviewBanner } from "@/components/preview-banner";
import { Button } from "@/components/ui/button";

export default function DeletionProgressPage() {
  const [legalHold, setLegalHold] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard/settings" className="text-xs text-ink-secondary hover:text-ink-primary">
            ← Workspace Settings
          </Link>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
            Deletion Progress &amp; Tombstone Receipt
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Step-by-step workspace purge status, pre-deletion export window, legal-hold indicator, and immutable tombstone receipt.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setLegalHold((v) => !v)}>
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          {legalHold ? "Clear legal-hold preview" : "Simulate legal hold"}
        </Button>
      </div>

      <PreviewBanner />

      {legalHold && (
        <div role="status" className="rounded-control bg-status-medium-bg border border-status-medium-border px-4 py-3 text-xs text-status-medium-fg">
          <strong>Legal hold active (preview):</strong> Automated evidence purge is paused until compliance hold is released. Tombstone receipt will not be issued while hold remains active.
        </div>
      )}

      <div className="rounded-inner bg-sheet border border-subtle divide-y divide-subtle">
        {DELETION_STAGES_PREVIEW.map((stage) => (
          <div key={stage.step} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-3">
              {stage.status === "completed" ? (
                <CheckCircle2 className="w-4 h-4 text-status-verified-fg mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <div>
                <div className="font-semibold text-sm text-ink-primary">
                  Step {stage.step}: {stage.label}
                </div>
                <p className="text-ink-secondary mt-0.5">{stage.detail}</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-ink-secondary capitalize">
              {legalHold && stage.step >= 3 ? "Paused (legal hold)" : stage.status.replace(/_/g, " ")}
            </span>
          </div>
        ))}
      </div>

      <section className="rounded-inner bg-code border border-subtle p-5 space-y-2 text-xs">
        <div className="flex items-center gap-2 text-ink-primary font-semibold">
          <FileArchive className="w-4 h-4 text-accent" aria-hidden="true" />
          <span>Tombstone Receipt (Preview placeholder)</span>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-ink-secondary font-mono pt-1">
          <div><dt className="text-ink-muted">Receipt ID</dt><dd>tmb_preview_0001_pending</dd></div>
          <div><dt className="text-ink-muted">Customer payload retained</dt><dd>0 bytes (after purge completion)</dd></div>
          <div><dt className="text-ink-muted">Export archive TTL</dt><dd>7 days post-request</dd></div>
          <div><dt className="text-ink-muted">Checksum</dt><dd>sha256:sample-preview-only</dd></div>
        </dl>
      </section>
    </div>
  );
}
