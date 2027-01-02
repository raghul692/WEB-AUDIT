import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";

export const metadata: Metadata = {
  title: "Security Architecture",
  description:
    "PostgreSQL FORCE ROW LEVEL SECURITY, secretless worker containers, SSRF egress-proxy pinning, and bounded execution ceilings.",
  alternates: { canonical: "/trust/security" },
};

const SPEC_HIGHLIGHTS = [
  { label: "Tenant isolation", value: "PostgreSQL FORCE RLS", detail: "Session-scoped GUCs" },
  { label: "Worker sandbox", value: "cap_drop: ALL · Read-Only", detail: "Zero DB or S3 secrets" },
  { label: "SSRF defense", value: "Sync 422 + egress-proxy", detail: "Per-hop IP validation" },
  { label: "Report integrity", value: "X-Report-SHA256", detail: "Frozen PDF + passphrase TTL" },
] as const;

const DEFENSE_LAYERS = [
  {
    layer: "01",
    title: "Tenant & Session Isolation",
    control: "FORCE ROW LEVEL SECURITY + HttpOnly CSRF",
    boundary: "PostgreSQL 16 + FastAPI",
    detail:
      "Every tenant-owned table enforces PostgreSQL FORCE ROW LEVEL SECURITY scoped to explicit transaction GUCs. Browser sessions rely on HttpOnly cookies paired with X-CSRF-Token verification.",
  },
  {
    layer: "02",
    title: "SSRF & Egress Boundary",
    control: "Synchronous 422 Gate + Internal worker_net",
    boundary: "API + egress-proxy:8888",
    detail:
      "Targets undergo canonicalization and synchronous 422 validation before queueing. Worker containers sit on an internal bridge network and route every HTTP hop through egress-proxy, blocking loopback, RFC1918, and 169.254.169.254 metadata IPs.",
  },
  {
    layer: "03",
    title: "Bounded Execution Ceilings",
    control: "Deterministic Crawl & Runtime Caps",
    boundary: "Orchestrator Budget Enforcer",
    detail:
      "Public scans enforce hard bounds: maximum 100 pages, crawl depth 4, 500 outbound requests, 5 MiB response size cap, per-host concurrency of 2, and a 15-minute wall-clock timeout.",
  },
  {
    layer: "04",
    title: "Secret Custody & Redacted Evidence",
    control: "Zero-Secret Worker + Pre-Storage Sanitizer",
    boundary: "worker-public + S3 / MinIO",
    detail:
      "worker-public runs with zero DATABASE_URL, SECRET_KEY, ENCRYPTION_KEY, or object storage keys. Captured headers and cookies mask sensitive values as [REDACTED] before storage, and exported PDFs carry SHA-256 checksums.",
  },
] as const;

const TOPOLOGY_COMPONENTS = [
  {
    component: "Control Plane API",
    service: "FastAPI (services/api)",
    scope: "Auth, RBAC, sync 422 SSRF validation, RLS transactions, frozen PDF generation",
  },
  {
    component: "Orchestrator & Scheduler",
    service: "Celery + Beat (services/orchestrator)",
    scope: "State machine transitions, budget enforcement, scoring, maintenance leases",
  },
  {
    component: "Public Engine Worker",
    service: "worker-public (Playwright + Python)",
    scope: "Isolated read-only execution of public adapters & offline axe-core v4.14.1",
  },
  {
    component: "Egress Proxy",
    service: "egress-proxy (:8888)",
    scope: "Out-of-container SSRF filter bridging worker_net to public egress_net",
  },
  {
    component: "Persistence & Storage",
    service: "PostgreSQL 16 · Redis 7 · S3/MinIO",
    scope: "Tenant-isolated findings, task queues, sanitized artifacts & SHA-256 PDFs",
  },
] as const;

export default function SecurityArchitecturePage() {
  return (
    <PublicShell>
      <div className="relative overflow-x-clip border-b border-subtle">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hero-blueprint-grid [mask-image:radial-gradient(ellipse_90%_80%_at_50%_10%,#000_55%,transparent_100%)]"
        />
        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-tag bg-accent-soft border border-accent-border text-[11.5px] font-medium text-accent">
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Security Architecture</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,3.8vw,3.1rem)] font-semibold text-ink-primary tracking-[-0.03em] leading-[1.08] max-w-[26ch]">
            Tenant isolation, secretless workers, and deterministic egress control.
          </h1>
          <p className="text-[15.5px] sm:text-[16.5px] text-ink-secondary max-w-[64ch] leading-[1.6]">
            Architectural controls verified directly in the production container topology, database migrations, and worker runtime boundaries.
          </p>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 space-y-14">
        <section aria-label="Architectural specification highlights">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-subtle border border-subtle rounded-inner overflow-hidden">
            {SPEC_HIGHLIGHTS.map((spec) => (
              <div key={spec.label} className="bg-rail p-5 sm:p-6 space-y-1.5">
                <div className="section-label">{spec.label}</div>
                <div className="font-mono text-[14px] font-medium text-ink-primary">{spec.value}</div>
                <div className="text-[12.5px] text-ink-secondary">{spec.detail}</div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="defense-heading" className="space-y-6">
          <div className="space-y-1.5">
            <div className="section-label">Layered controls</div>
            <h2 id="defense-heading" className="font-display text-[24px] sm:text-[28px] font-semibold text-ink-primary">
              Architectural Defense Matrix
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DEFENSE_LAYERS.map((item) => (
              <article
                key={item.layer}
                className="rounded-inner border border-subtle bg-rail p-5 sm:p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11.5px] text-accent">LAYER {item.layer}</span>
                    <span className="font-mono text-[11px] text-ink-muted">{item.boundary}</span>
                  </div>
                  <h3 className="font-display text-[18px] font-semibold text-ink-primary">
                    {item.title}
                  </h3>
                  <div className="text-[13px] font-medium text-status-verified-fg">{item.control}</div>
                  <p className="text-[13.5px] text-ink-secondary leading-[1.6]">{item.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="topology-table-heading" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="section-label">Runtime services</div>
              <h2 id="topology-table-heading" className="font-display text-[22px] sm:text-[26px] font-semibold text-ink-primary">
                Container Topology &amp; Data Custody
              </h2>
            </div>
            <Link
              href="/trust"
              className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-accent hover:underline underline-offset-4 min-h-[36px]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Trust Center</span>
            </Link>
          </div>

          <div className="rounded-inner border border-subtle bg-code overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-[11.5px] font-mono uppercase tracking-wider text-ink-muted bg-code-head">
                  <th className="py-3 px-4 font-medium">Component</th>
                  <th className="py-3 px-4 font-medium">Runtime Service</th>
                  <th className="py-3 px-4 font-medium">Verified Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-[13.5px]">
                {TOPOLOGY_COMPONENTS.map((row) => (
                  <tr key={row.component}>
                    <td className="py-3.5 px-4 font-medium text-ink-primary">{row.component}</td>
                    <td className="py-3.5 px-4 font-mono text-[12px] text-accent">{row.service}</td>
                    <td className="py-3.5 px-4 text-ink-secondary">{row.scope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
