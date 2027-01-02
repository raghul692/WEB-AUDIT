"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { CodeWell } from "@/components/ui/code-well";
import { DEMO_ENGINES, DEMO_FINDINGS } from "@/data/demo-fixtures";
import {
  SAMPLE_CWV_METRICS,
  WORKBENCH_ITEMS,
  type WorkbenchCaseId,
  type WorkbenchNavItem,
} from "./landing-data";

const FINDING_BY_CASE: Partial<Record<WorkbenchCaseId, (typeof DEMO_FINDINGS)[number]>> = {
  cors: DEMO_FINDINGS.find((f) => f.id === "2") ?? DEMO_FINDINGS[1],
  csp: DEMO_FINDINGS.find((f) => f.id === "3") ?? DEMO_FINDINGS[2],
};

function toneDotClass(tone: WorkbenchNavItem["tone"]): string {
  if (tone === "high") return "bg-status-high-fg";
  if (tone === "verified") return "bg-status-verified-fg";
  return "bg-ink-muted";
}

function WorkbenchDiffPanel({ caseId }: { readonly caseId: "cors" | "csp" }) {
  const finding = FINDING_BY_CASE[caseId] ?? DEMO_FINDINGS[1];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-subtle">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <SeverityBadge severity={finding.severity} />
          <span className="text-[13.5px] font-medium text-ink-primary">{finding.title}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <VerificationBadge verification={finding.verification} />
          <span className="font-mono text-[11px] text-ink-muted">{finding.ruleId}</span>
        </div>
      </div>

      <div className="text-[12px] text-ink-muted font-mono truncate">{finding.asset}</div>

      <CodeWell
        label="Sanitized evidence & remediation diff"
        copyable={false}
        lines={[...finding.evidence.slice(1), ...finding.diff]}
      />
    </div>
  );
}

function WorkbenchCwvPanel() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-subtle">
        <div>
          <div className="text-[13.5px] font-medium text-ink-primary">
            Chromium Lab Core Web Vitals
          </div>
          <div className="text-[12px] text-ink-muted">
            Measured via PerformanceObserver · Separate from CrUX real-user field data
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-tag bg-status-verified-bg border border-status-verified-border text-[11px] font-medium text-status-verified-fg">
          Illustrative Lab
        </span>
      </div>

      <div className="space-y-2.5">
        {SAMPLE_CWV_METRICS.map((item) => (
          <div key={item.metric} className="space-y-1">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="font-mono font-medium text-ink-primary">{item.metric}</span>
              <span className="text-ink-secondary">
                <strong className="font-mono text-ink-primary font-medium">{item.valueLabel}</strong>
                <span className="text-ink-muted ml-2">({item.thresholdLabel})</span>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
              <div
                className="h-full rounded-full bg-status-verified-fg transition-all duration-standard"
                style={{ width: `${item.fillPercent}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function WorkbenchCoveragePanel() {
  const rows = [
    { label: "Offline axe-core v4.14.1 (WCAG 2.1 AA)", value: "1.4s", untested: false },
    { label: "HTTP Headers & TLS Posture", value: "1.1s", untested: false },
    { label: "Nuclei CLI (optional binary)", value: "Not tested", untested: true },
    { label: DEMO_ENGINES[7]?.name ?? "API Contracts", value: "Not tested", untested: true },
    { label: "Deep Audit (disabled in public mode)", value: "Disabled", untested: true },
  ] as const;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-subtle">
        <div className="text-[13.5px] font-medium text-ink-primary">
          Accessibility &amp; Honest Coverage Breakdown
        </div>
        <span className="font-mono text-[11.5px] text-status-verified-fg">84% coverage</span>
      </div>

      <div className="divide-y divide-subtle rounded-control border border-subtle bg-code overflow-hidden">
        {rows.map((row) => (
          <div
            key={row.label}
            className="px-3 py-2 flex items-center justify-between gap-3 text-[12.5px]"
          >
            <span className="text-ink-primary truncate">{row.label}</span>
            {row.untested ? (
              <span className="untested-chip shrink-0">{row.value}</span>
            ) : (
              <span className="font-mono text-[12px] text-status-verified-fg shrink-0">
                {row.value}
              </span>
            )}
          </div>
        ))}
      </div>

      <p className="text-[12px] text-ink-muted">
        Unrun or disabled checks remain labeled <span className="text-ink-secondary font-medium">Not tested</span> and never inflate pass scores.
      </p>
    </div>
  );
}

/** Interactive audit workbench hero showcase grounded in demo-fixtures.ts. */
export function InstrumentPreview() {
  const [activeCase, setActiveCase] = useState<WorkbenchCaseId>("cors");

  return (
    <aside
      aria-label="Sample audit output preview"
      className="rounded-outer bg-sheet border border-subtle shadow-grounded overflow-hidden"
    >
      {/* Window Chrome + Dual Score/Coverage Header */}
      <div className="px-4 py-3 bg-rail border-b border-subtle flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center px-2 py-0.5 rounded-tag bg-status-medium-bg border border-status-medium-border text-[11px] font-medium text-status-medium-fg">
            Sample output
          </span>
          <span className="font-mono text-[12px] text-ink-primary">example-checkout.com</span>
        </div>

        <div className="flex items-center gap-4 text-[12px] tabular-nums">
          <div className="flex items-center gap-2">
            <span className="text-ink-muted">Posture</span>
            <span className="font-mono font-medium text-accent">68/100</span>
          </div>
          <div className="h-3 w-px bg-subtle" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <span className="text-ink-muted">Coverage</span>
            <span className="font-mono font-medium text-status-verified-fg">84%</span>
          </div>
        </div>
      </div>

      {/* Workbench Split Body */}
      <div className="grid grid-cols-1 md:grid-cols-[190px_1fr] bg-canvas">
        <div
          role="group"
          aria-label="Sample inspection views"
          className="border-b md:border-b-0 md:border-r border-subtle bg-rail/60 p-2 flex md:flex-col gap-1 overflow-x-auto"
        >
          {WORKBENCH_ITEMS.map((item) => {
            const selected = item.id === activeCase;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setActiveCase(item.id)}
                className={`text-left px-2.5 py-2 rounded-control border transition-colors duration-quick min-h-[44px] md:min-h-0 shrink-0 md:shrink flex flex-col gap-0.5 ${
                  selected
                    ? "bg-interactive border-strong text-ink-primary"
                    : "border-transparent text-ink-secondary hover:bg-elevated hover:text-ink-primary"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-ink-muted">
                    <span className={`w-1.5 h-1.5 rounded-full ${toneDotClass(item.tone)}`} />
                    {item.code}
                  </span>
                </div>
                <span className="text-[12px] font-medium whitespace-nowrap md:whitespace-normal truncate">
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 sm:p-4 min-w-0">
          {(activeCase === "cors" || activeCase === "csp") && (
            <WorkbenchDiffPanel caseId={activeCase} />
          )}
          {activeCase === "cwv" && <WorkbenchCwvPanel />}
          {activeCase === "coverage" && <WorkbenchCoveragePanel />}
        </div>
      </div>

      {/* Footer Strip */}
      <div className="px-4 py-2.5 border-t border-subtle bg-rail flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
          <span>Synthetic fixture · SHA-256 PDF &amp; passphrase share</span>
        </span>
        <span className="font-mono text-[11px] text-ink-secondary">
          worker-public · zero DB/S3 secrets
        </span>
      </div>
    </aside>
  );
}
