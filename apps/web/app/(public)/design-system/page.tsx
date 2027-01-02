import React from "react";
import type { Metadata } from "next";
import { PublicShell } from "@/components/shells/public-shell";

export const metadata: Metadata = {
  title: "Design System",
  description:
    "Warm Graphite & Daylight Stone design tokens, typography scales, and orthogonal security status taxonomies.",
  alternates: { canonical: "/design-system" },
};
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { WorkflowBadge } from "@/components/workflow-badge";
import { CodeWell } from "@/components/ui/code-well";
import { PartialCoverageBanner } from "@/components/ui/partial-coverage-banner";
import { ScoreGauge } from "@/components/ui/score-gauge";

const SURFACE_PLATES = [
  {
    tag: "Canvas",
    token: "--surface-canvas",
    className: "bg-canvas",
    desc: "Primary viewport root & editorial canvas",
  },
  {
    tag: "Rail",
    token: "--surface-rail",
    className: "bg-rail",
    desc: "Sidebar navigation, table shells, & secondary rails",
  },
  {
    tag: "Sheet",
    token: "--surface-sheet",
    className: "bg-sheet",
    desc: "Primary content panels, cards, & drawers",
  },
  {
    tag: "Elevated",
    token: "--surface-elevated",
    className: "bg-elevated",
    desc: "Menus, tooltips, & active overlays",
  },
  {
    tag: "Interactive",
    token: "--surface-interactive",
    className: "bg-interactive",
    desc: "Hover states, selected tabs, & skeleton tracks",
  },
  {
    tag: "Code Well",
    token: "--surface-code",
    className: "bg-code",
    desc: "Input fields, evidence payloads, & diff wells",
  },
] as const;

const STATUS_TOKENS = [
  { label: "Critical", token: "--status-critical-fg", swatch: "bg-status-critical-fg" },
  { label: "High / Primary Action", token: "--status-high-fg", swatch: "bg-status-high-fg" },
  { label: "Medium", token: "--status-medium-fg", swatch: "bg-status-medium-fg" },
  { label: "Low / Info", token: "--status-low-fg", swatch: "bg-status-low-fg" },
  { label: "Verified", token: "--status-verified-fg", swatch: "bg-status-verified-fg" },
  { label: "Not Tested", token: "--status-untested-fg", swatch: "bg-status-untested-fg" },
] as const;

export default function DesignSystemPage() {
  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-10 space-y-10">
        <header className="pb-6 border-b border-subtle flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[65ch]">
            <div className="section-label">Design Specification · Warm Graphite Instrument</div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold text-ink-primary tracking-[-0.03em] mt-1">
              Warm Graphite Instrument Design System
            </h1>
            <p className="text-[14.5px] text-ink-secondary mt-1.5 leading-relaxed">
              Layered semantic surface tokens, non-blur hairline boundaries, Bricolage Grotesque, IBM Plex Sans &amp; JetBrains Mono typography with Noto Sans Tamil fallback, and four orthogonal security taxonomies.
            </p>
          </div>
          <span className="text-[12.5px] text-ink-muted">
            Bricolage Grotesque · IBM Plex Sans · JetBrains Mono · Noto Sans Tamil · WCAG 2.2 AA
          </span>
        </header>

        <section className="space-y-4">
          <h2 className="text-[18px] font-semibold text-ink-primary">Semantic Surface Ladder</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {SURFACE_PLATES.map((plate) => (
              <div
                key={plate.tag}
                className={`rounded-[8px] border border-subtle p-4 space-y-2 ${plate.className}`}
              >
                <div className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-semibold text-ink-primary">{plate.tag}</span>
                  <span className="font-mono text-[11.5px] text-ink-muted">{plate.token}</span>
                </div>
                <p className="text-[13px] text-ink-secondary">{plate.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-[18px] font-semibold text-ink-primary">Semantic Status Tokens</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {STATUS_TOKENS.map((item) => (
              <div key={item.label} className="rounded-[8px] bg-rail border border-subtle p-3 space-y-2">
                <div className={`h-2.5 w-full rounded-[3px] ${item.swatch}`} aria-hidden="true" />
                <div className="text-[12.5px] font-medium text-ink-primary">{item.label}</div>
                <div className="font-mono text-[11px] text-ink-muted truncate">{item.token}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="rounded-[8px] bg-sheet border border-subtle p-5 space-y-5">
            <h2 className="text-[16.5px] font-semibold text-ink-primary">Four Orthogonal Taxonomies</h2>
            <div className="space-y-4">
              <div>
                <div className="section-label mb-2">1. Severity</div>
                <div className="flex flex-wrap gap-2">
                  <SeverityBadge severity="critical" />
                  <SeverityBadge severity="high" />
                  <SeverityBadge severity="medium" />
                  <SeverityBadge severity="low" />
                  <SeverityBadge severity="informational" />
                </div>
              </div>
              <div>
                <div className="section-label mb-2">2. Verification Proof</div>
                <div className="flex flex-wrap gap-2">
                  <VerificationBadge verification="confirmed" />
                  <VerificationBadge verification="likely" />
                  <VerificationBadge verification="potential" />
                  <VerificationBadge verification="not_reproducible" />
                  <VerificationBadge verification="not_tested" />
                </div>
              </div>
              <div>
                <div className="section-label mb-2">3. Confidence</div>
                <div className="flex flex-wrap gap-2">
                  <ConfidenceBadge confidence="high" />
                  <ConfidenceBadge confidence="medium" />
                  <ConfidenceBadge confidence="low" />
                </div>
              </div>
              <div>
                <div className="section-label mb-2">4. Workflow State</div>
                <div className="flex flex-wrap gap-2">
                  <WorkflowBadge status="new" />
                  <WorkflowBadge status="triaged" />
                  <WorkflowBadge status="in_progress" />
                  <WorkflowBadge status="fixed_pending_verification" />
                  <WorkflowBadge status="resolved" />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <ScoreGauge score={68} />

            <CodeWell
              label="Sanitized Evidence Diff Well"
              lines={[
                { text: "strict-transport-security: max-age=31536000" },
                { text: "- content-security-policy: (missing header)", variant: "err" },
                { text: "+ content-security-policy: default-src 'self'", variant: "fix" },
                { text: "authorization: [redacted]" },
              ]}
            />
            <PartialCoverageBanner
              notTestedCount={3}
              message="3 authenticated engines marked Not tested until read-only verification credentials are attached."
              actionHref="/dashboard/targets"
              actionLabel="Configure credentials"
            />
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
