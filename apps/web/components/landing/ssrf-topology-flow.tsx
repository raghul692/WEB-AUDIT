"use client";

import React, { useState } from "react";
import { Check, Lock, ShieldAlert } from "lucide-react";
import { TOPOLOGY_STAGES, type TopologyStage } from "./landing-data";

type StageId = TopologyStage["id"];

function nodeStroke(active: boolean): string {
  return active ? "var(--action-primary)" : "var(--border-subtle)";
}

function nodeFill(active: boolean): string {
  return active ? "var(--surface-elevated)" : "var(--surface-sheet)";
}

function TopologyDiagram({
  activeId,
  onSelect,
}: {
  readonly activeId: StageId;
  readonly onSelect: (id: StageId) => void;
}) {
  return (
    <div className="rounded-inner border border-subtle bg-code p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="font-mono text-ink-muted">NETWORK &amp; EXECUTION BOUNDARY</span>
        <span className="inline-flex items-center gap-1.5 text-status-verified-fg font-mono text-[11px]">
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>worker_net: internal</span>
        </span>
      </div>

      <svg
        viewBox="0 0 640 245"
        aria-hidden="true"
        className="w-full h-auto select-none"
      >
        {/* Dashed worker_net isolation zone */}
        <rect
          x="194"
          y="14"
          width="274"
          height="136"
          rx="10"
          fill="var(--surface-rail)"
          fillOpacity="0.65"
          stroke="var(--border-strong)"
          strokeDasharray="5 4"
        />
        <text x="208" y="34" fill="var(--text-muted)" fontSize="10.5" fontFamily="monospace">
          worker_net (no direct internet)
        </text>

        {/* Flow connectors */}
        <path d="M156 84 L208 84" stroke={activeId === "preflight" || activeId === "worker" ? "var(--action-primary)" : "var(--border-strong)"} strokeWidth="2" />
        <path d="M324 84 L350 84" stroke={activeId === "worker" || activeId === "egress" ? "var(--action-primary)" : "var(--border-strong)"} strokeWidth="2" />
        <path d="M454 84 L506 84" stroke={activeId === "egress" ? "var(--status-verified-fg)" : "var(--border-strong)"} strokeWidth="2" />
        <path d="M402 122 L402 174" stroke="var(--status-critical-fg)" strokeWidth="1.5" strokeDasharray="4 3" />

        {/* Node 1: API Preflight */}
        <g onClick={() => onSelect("preflight")} className="cursor-pointer">
          <rect
            x="18"
            y="48"
            width="138"
            height="72"
            rx="8"
            fill={nodeFill(activeId === "preflight")}
            stroke={nodeStroke(activeId === "preflight")}
            strokeWidth="1.5"
          />
          <text x="32" y="74" fill="var(--accent-text)" fontSize="10.5" fontFamily="monospace">01 PREFLIGHT</text>
          <text x="32" y="94" fill="var(--text-primary)" fontSize="12.5" fontWeight="600">API 422 Gate</text>
          <text x="32" y="110" fill="var(--text-muted)" fontSize="10.5">Canonicalize + SSRF</text>
        </g>

        {/* Node 3: Secretless Worker */}
        <g onClick={() => onSelect("worker")} className="cursor-pointer">
          <rect
            x="208"
            y="48"
            width="116"
            height="72"
            rx="8"
            fill={nodeFill(activeId === "worker")}
            stroke={nodeStroke(activeId === "worker")}
            strokeWidth="1.5"
          />
          <text x="220" y="74" fill="var(--accent-text)" fontSize="10.5" fontFamily="monospace">03 WORKER</text>
          <text x="220" y="94" fill="var(--text-primary)" fontSize="12.5" fontWeight="600">worker-public</text>
          <text x="220" y="110" fill="var(--text-muted)" fontSize="10.5">Zero DB/S3 keys</text>
        </g>

        {/* Node 2: Egress Proxy */}
        <g onClick={() => onSelect("egress")} className="cursor-pointer">
          <rect
            x="350"
            y="48"
            width="104"
            height="72"
            rx="8"
            fill={nodeFill(activeId === "egress")}
            stroke={nodeStroke(activeId === "egress")}
            strokeWidth="1.5"
          />
          <text x="362" y="74" fill="var(--accent-text)" fontSize="10.5" fontFamily="monospace">02 EGRESS</text>
          <text x="362" y="94" fill="var(--text-primary)" fontSize="12.5" fontWeight="600">egress-proxy</text>
          <text x="362" y="110" fill="var(--text-muted)" fontSize="10.5">Hop IP pin :8888</text>
        </g>

        {/* Public Target Allowed */}
        <rect x="506" y="54" width="116" height="60" rx="8" fill="var(--status-verified-bg)" stroke="var(--status-verified-fg)" strokeWidth="1.25" />
        <text x="518" y="79" fill="var(--status-verified-fg)" fontSize="10.5" fontFamily="monospace">ALLOWED</text>
        <text x="518" y="97" fill="var(--text-primary)" fontSize="12" fontWeight="600">Public Target</text>

        {/* Blocked Internal/Metadata */}
        <rect x="322" y="174" width="160" height="48" rx="7" fill="var(--status-critical-bg)" stroke="var(--status-critical-fg)" strokeWidth="1.2" />
        <text x="334" y="195" fill="var(--status-critical-fg)" fontSize="10" fontFamily="monospace">BLOCKED BY SSRF</text>
        <text x="334" y="211" fill="var(--text-secondary)" fontSize="10.5" fontFamily="monospace">10.x · 127.x · 169.254</text>

        {/* Node 4: Storage & Frozen PDF */}
        <g onClick={() => onSelect("artifacts")} className="cursor-pointer">
          <rect
            x="18"
            y="168"
            width="202"
            height="60"
            rx="8"
            fill={nodeFill(activeId === "artifacts")}
            stroke={nodeStroke(activeId === "artifacts")}
            strokeWidth="1.5"
          />
          <text x="32" y="191" fill="var(--accent-text)" fontSize="10.5" fontFamily="monospace">04 ARTIFACTS &amp; RLS</text>
          <text x="32" y="210" fill="var(--text-primary)" fontSize="12" fontWeight="600">Redacted DB + SHA-256 PDF</text>
        </g>

        {/* Connect Worker back to Artifact box cleanly */}
        <path
          d="M266 120 L266 198 L220 198"
          fill="none"
          stroke={activeId === "artifacts" ? "var(--action-primary)" : "var(--border-strong)"}
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

/** Interactive SSRF & Isolation Architecture Flow section. */
export function SsrfTopologyFlow() {
  const [activeId, setActiveId] = useState<StageId>("preflight");
  const current = TOPOLOGY_STAGES.find((s) => s.id === activeId) ?? TOPOLOGY_STAGES[0];

  return (
    <section
      id="architecture"
      aria-labelledby="topology-heading"
      className="py-16 lg:py-24 border-t border-subtle space-y-8 scroll-mt-20"
    >
      <div className="max-w-[66ch] space-y-2.5">
        <div className="section-label">Execution &amp; isolation architecture</div>
        <h2
          id="topology-heading"
          className="font-display text-[26px] sm:text-[34px] font-semibold text-ink-primary leading-[1.12] tracking-[-0.03em]"
        >
          Every scan crosses four verifiable isolation boundaries.
        </h2>
        <p className="text-[15.5px] text-ink-secondary leading-[1.6]">
          Select any stage to trace how untrusted URLs are validated synchronously, routed through a secretless worker, and frozen into redacted reports.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[44fr_56fr] gap-6 items-start">
        <div className="space-y-2.5" role="tablist" aria-label="Execution stages">
          {TOPOLOGY_STAGES.map((stage) => {
            const active = stage.id === activeId;
            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveId(stage.id)}
                className={`w-full text-left rounded-inner border p-4 transition-colors duration-quick ${
                  active
                    ? "bg-sheet border-strong"
                    : "bg-rail/60 border-subtle hover:bg-rail hover:border-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono text-[12px] px-2 py-0.5 rounded-tag border shrink-0 ${
                        active
                          ? "bg-accent-soft border-accent-border text-accent"
                          : "bg-code border-subtle text-ink-muted"
                      }`}
                    >
                      {stage.step}
                    </span>
                    <span className="text-[15px] font-semibold text-ink-primary truncate">
                      {stage.title}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted hidden sm:inline shrink-0">
                    {stage.boundary}
                  </span>
                </div>
                {active && (
                  <p className="mt-2.5 text-[13.5px] text-ink-secondary leading-[1.6]">
                    {stage.summary}
                  </p>
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-4">
          <TopologyDiagram activeId={activeId} onSelect={setActiveId} />

          <div className="rounded-inner border border-subtle bg-rail p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-ink-primary">
                Enforced invariants · {current.title}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-accent">
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{current.boundary}</span>
              </span>
            </div>
            <ul className="space-y-2">
              {current.invariants.map((inv) => (
                <li key={inv} className="flex items-start gap-2.5 text-[13px] text-ink-secondary">
                  <Check className="w-4 h-4 text-status-verified-fg shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{inv}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
