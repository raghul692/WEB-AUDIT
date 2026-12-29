"use client";

import React, { useState } from "react";
import { FileCheck2, LockKeyhole } from "lucide-react";
import { BOUNDED_BUDGETS } from "./landing-data";

const SIMULATOR_PROFILES = {
  partial: {
    label: "Deep & Nuclei Off (Default)",
    posture: 68,
    coverage: 64,
    notTested: 4,
    note: "Unconfigured or disabled checks stay marked Not tested — score never inflates.",
  },
  full_public: {
    label: "All 13 Public Adapters",
    posture: 68,
    coverage: 88,
    notTested: 3,
    note: "Deep modules (#04, #05, #16) remain Not tested in public mode; Posture stays deterministic.",
  },
} as const;

type SimMode = keyof typeof SIMULATOR_PROFILES;

/** Asymmetric Bento showcase highlighting honest telemetry, redaction, and bounded crawl limits. */
export function BentoTelemetryGrid() {
  const [simMode, setSimMode] = useState<SimMode>("partial");
  const [redactedView, setRedactedView] = useState(true);
  const activeSim = SIMULATOR_PROFILES[simMode];

  return (
    <section aria-labelledby="bento-heading" className="py-16 lg:py-24 border-t border-subtle space-y-8">
      <div className="max-w-[64ch] space-y-2.5">
        <div className="section-label">Built for honest audits</div>
        <h2
          id="bento-heading"
          className="font-display text-[26px] sm:text-[34px] font-semibold text-ink-primary leading-[1.12] tracking-[-0.03em]"
        >
          Proof without inflated scores or leaked secrets.
        </h2>
        <p className="text-[15.5px] text-ink-secondary leading-[1.6]">
          Inspect how coverage stays separated from risk posture, sensitive headers redact before storage, and every run respects strict crawl bounds.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Tile A: Score vs Coverage Interactive Meter */}
        <article className="lg:col-span-7 rounded-inner border border-subtle bg-rail p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="section-label">Deterministic scoring</div>
              <h3 className="font-display text-[19px] font-semibold text-ink-primary">
                Score vs. Coverage separation
              </h3>
            </div>
            <div className="inline-flex p-1 rounded-control bg-code border border-subtle gap-1">
              {(Object.keys(SIMULATOR_PROFILES) as SimMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={simMode === mode}
                  onClick={() => setSimMode(mode)}
                  className={`px-2.5 py-1.5 rounded-tag text-[11.5px] font-medium transition-colors duration-quick min-h-[36px] ${
                    simMode === mode
                      ? "bg-interactive text-ink-primary border border-subtle"
                      : "text-ink-muted hover:text-ink-primary border border-transparent"
                  }`}
                >
                  {SIMULATOR_PROFILES[mode].label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-control border border-subtle bg-code p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
              <div className="space-y-1.5">
                <span className="text-[12px] text-ink-muted">Posture Index</span>
                <div className="font-mono text-[22px] font-medium text-accent">
                  {activeSim.posture} / 100
                </div>
                <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                  <div className="h-full bg-action" style={{ width: `${activeSim.posture}%` }} />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[12px] text-ink-muted">Executed Coverage</span>
                <div className="font-mono text-[22px] font-medium text-status-verified-fg">
                  {activeSim.coverage}%
                </div>
                <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-status-verified-fg transition-all duration-standard"
                    style={{ width: `${activeSim.coverage}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[12px] text-ink-muted">Unrun Modules</span>
                <div className="pt-1">
                  <span className="untested-chip">{activeSim.notTested} marked Not tested</span>
                </div>
                <div className="font-mono text-[11px] text-ink-muted">not_tested != pass</div>
              </div>
            </div>

            <p className="text-[12.5px] text-ink-secondary border-t border-subtle pt-3">
              {activeSim.note}
            </p>
          </div>
        </article>

        {/* Tile B: Inline Secret Redaction & Frozen PDF Seal */}
        <article className="lg:col-span-5 rounded-inner border border-subtle bg-rail p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="section-label">Evidence &amp; PDF integrity</div>
              <h3 className="font-display text-[19px] font-semibold text-ink-primary">
                Inline redaction &amp; SHA-256 stamp
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setRedactedView((prev) => !prev)}
              className="px-2.5 py-1 rounded-tag border border-strong text-[11.5px] font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick min-h-[36px] shrink-0"
            >
              {redactedView ? "Inspect capture rule" : "View stored output"}
            </button>
          </div>

          <div className="rounded-control border border-subtle bg-code p-3.5 font-mono text-[12px] space-y-2">
            <div className="text-ink-muted">
              {redactedView ? "// Stored sanitized artifact" : "// In-memory sanitizer policy"}
            </div>
            {redactedView ? (
              <div className="space-y-1.5 text-ink-secondary">
                <div>
                  authorization:{" "}
                  <span className="px-1.5 py-0.5 rounded-tag bg-interactive border border-subtle text-[11px] text-ink-primary">
                    [REDACTED]
                  </span>
                </div>
                <div>
                  set-cookie: session=
                  <span className="px-1.5 py-0.5 rounded-tag bg-interactive border border-subtle text-[11px] text-ink-primary">
                    [REDACTED]
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 text-status-high-fg">
                <div>pattern: Authorization / Cookie / Bearer / API keys</div>
                <div>action: masked before DB or S3 write</div>
              </div>
            )}
          </div>

          <div className="rounded-control border border-subtle bg-sheet px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1.5 text-ink-primary font-medium">
              <FileCheck2 className="w-4 h-4 text-status-verified-fg" aria-hidden="true" />
              <span>Frozen PDF · X-Report-SHA256</span>
            </span>
            <span className="inline-flex items-center gap-1 text-ink-muted font-mono text-[11px]">
              <LockKeyhole className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              <span>Expiring passphrase link</span>
            </span>
          </div>
        </article>

        {/* Tile C: Multi-Engine Matrix & Bounded Ceilings */}
        <article className="lg:col-span-12 rounded-inner border border-subtle bg-rail p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-[40fr_60fr] gap-6 items-center">
          <div className="space-y-2.5">
            <div className="section-label">Bounded execution &amp; tenant isolation</div>
            <h3 className="font-display text-[19px] font-semibold text-ink-primary">
              Hard resource caps across pinned browsers
            </h3>
            <p className="text-[13.5px] text-ink-secondary leading-[1.6]">
              Scans run across pinned Chromium, Firefox, and WebKit builds with offline{" "}
              <span className="font-mono text-ink-primary">axe-core v4.14.1</span>, backed by PostgreSQL{" "}
              <span className="font-mono text-ink-primary">FORCE ROW LEVEL SECURITY</span>,{" "}
              <span className="font-mono text-ink-primary">HttpOnly</span> cookies, and{" "}
              <span className="font-mono text-ink-primary">X-CSRF-Token</span> headers.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {BOUNDED_BUDGETS.map((budget) => (
              <div
                key={budget.label}
                className="rounded-control border border-subtle bg-code p-3.5 space-y-1"
              >
                <div className="text-[11.5px] text-ink-muted">{budget.label}</div>
                <div className="font-mono text-[17px] font-medium text-ink-primary tabular-nums">
                  {budget.value}
                </div>
                <div className="text-[11.5px] text-ink-secondary">{budget.detail}</div>
              </div>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
