"use client";

import React, { useState } from "react";
import Link from "next/link";
import { PublicShell } from "@/components/shells/public-shell";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { CodeWell } from "@/components/ui/code-well";
import { Tabs } from "@/components/ui/tabs";
import { DEMO_ENGINES, DEMO_FINDINGS } from "@/data/demo-fixtures";
import { AUDIT_ENGINES } from "@/lib/engines";

const SEVERITY_TAB_OPTIONS = [
  { value: "all" as const, label: "All" },
  { value: "critical" as const, label: "Critical" },
  { value: "high" as const, label: "High" },
];
type SeverityFilter = "all" | "critical" | "high";

const DETAIL_TABS = [
  { id: "evidence", label: "Sanitized Evidence" },
  { id: "diff", label: "Remediation Diff" },
] as const;
type DetailTab = (typeof DETAIL_TABS)[number]["id"];

export default function InteractiveDemoPage() {
  const [sevFilter, setSevFilter] = useState<SeverityFilter>("all");
  const [selectedId, setSelectedId] = useState("1");
  const [tab, setTab] = useState<DetailTab>("evidence");

  const visibleFindings = DEMO_FINDINGS.filter((f) =>
    sevFilter === "all" ? true : f.severity === sevFilter
  );
  const selected =
    visibleFindings.find((f) => f.id === selectedId) || visibleFindings[0] || DEMO_FINDINGS[0];

  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-10 space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-subtle">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-status-medium-border bg-status-medium-bg text-[11.5px] font-medium text-status-medium-fg">
                Synthetic Demo Data
              </span>
              <span className="section-label">Read-only interactive sandbox · Sample checkout target</span>
            </div>
            <h1 className="text-[26px] sm:text-[30px] font-semibold text-ink-primary tracking-[-0.025em]">
              Explore a bounded security &amp; quality audit
            </h1>
            <p className="text-[14px] text-ink-secondary max-w-[65ch]">
              Inspect sanitized evidence, deterministic retest logs, and remediation diffs from sample run{" "}
              <span className="font-mono text-ink-primary">run_demo_94f1</span>.
            </p>
          </div>
          <Link
            href="/register"
            className="h-9 min-h-[44px] sm:min-h-[36px] px-4 rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
          >
            Launch Scan on Your Target
          </Link>
        </header>

        {/* Full 15-Engine Catalog Strip */}
        <section aria-label="All 15 audit engines" className="space-y-2.5">
          {(() => {
            const engineStates = AUDIT_ENGINES.map((engine) => {
              const demoMatch = DEMO_ENGINES.find((d) =>
                d.name.toLowerCase().includes(engine.shortName.split(" ")[0].toLowerCase())
              );
              const isUntested = demoMatch?.status === "untested" || engine.mode === "deep";
              return { engine, demoMatch, isUntested };
            });
            const sampledCount = engineStates.filter((e) => !e.isUntested).length;
            const notTestedCount = engineStates.length - sampledCount;
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="section-label">
                    All {AUDIT_ENGINES.length} Audit Engine Tracks (16 Catalog Adapters)
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {sampledCount} sampled in demo run · {notTestedCount} marked Not tested
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {engineStates.map(({ engine, demoMatch, isUntested }) => (
                    <div
                      key={engine.id}
                      className="rounded-control bg-rail border border-subtle px-3 py-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] text-accent">
                          #{String(engine.number).padStart(2, "0")}
                        </span>
                        <span className="text-[11px] text-ink-muted uppercase">
                          {engine.mode === "deep" ? "Deep" : "Public"}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-ink-primary truncate" title={engine.name}>
                        {engine.shortName}
                      </div>
                      <div
                        className={`text-xs tabular-nums ${
                          isUntested ? "text-status-untested-fg" : "text-status-verified-fg"
                        }`}
                      >
                        {demoMatch?.time || (isUntested ? "Not tested" : "Sampled")}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            );
          })()}
        </section>

        {/* Split Triage Sandbox */}
        <section className="grid grid-cols-1 lg:grid-cols-[42fr_58fr] gap-6 items-start">
          <div className="space-y-3">
            <Tabs
              ariaLabel="Filter sample findings by severity"
              idPrefix="demo-filter"
              options={SEVERITY_TAB_OPTIONS}
              value={sevFilter}
              onChange={setSevFilter}
            />

            <div
              id="demo-findings-list"
              role="tabpanel"
              aria-labelledby={`demo-filter-${sevFilter}`}
              className="rounded-[8px] border border-subtle divide-y divide-subtle bg-rail overflow-hidden"
            >
              {visibleFindings.map((item) => {
                const active = item.id === selected.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left p-3.5 transition-colors duration-quick flex flex-col gap-1.5 ${
                      active ? "bg-interactive" : "hover:bg-elevated"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11.5px] text-accent">{item.ruleId}</span>
                      <SeverityBadge severity={item.severity} />
                    </div>
                    <div className="text-[14px] font-medium text-ink-primary">{item.title}</div>
                    <div className="font-mono text-[11.5px] text-ink-muted truncate">{item.asset}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-[8px] bg-sheet border border-subtle p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-subtle">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={selected.severity} />
                  <VerificationBadge verification={selected.verification} />
                  <span className="font-mono text-[11.5px] text-ink-muted">{selected.ruleId}</span>
                </div>
                <h2 className="text-[16.5px] font-semibold text-ink-primary">{selected.title}</h2>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Finding evidence views"
              className="flex items-center gap-4 border-b border-subtle"
            >
              {DETAIL_TABS.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`demo-tab-${t.id}`}
                    aria-selected={active}
                    aria-controls={`demo-panel-${t.id}`}
                    onClick={() => setTab(t.id)}
                    className={`min-h-[44px] sm:min-h-[36px] py-2 text-[13px] font-medium border-b-2 transition-colors duration-quick ${
                      active
                        ? "text-ink-primary border-focus"
                        : "text-ink-secondary border-transparent hover:text-ink-primary"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div
              id={`demo-panel-${tab}`}
              role="tabpanel"
              aria-labelledby={`demo-tab-${tab}`}
            >
              <CodeWell
                label={tab === "evidence" ? "Sanitized Payload" : "Deterministic Remediation Patch"}
                lines={tab === "evidence" ? selected.evidence : selected.diff}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-[13px] text-ink-secondary">
              <span>Compatible retest available inside authenticated workspace</span>
              <Link
                href="/register"
                className="min-h-[24px] inline-flex items-center text-accent font-medium hover:underline underline-offset-4"
              >
                Run on your app
              </Link>
            </div>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
