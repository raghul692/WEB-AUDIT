import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, LockKeyhole, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";

export const metadata: Metadata = {
  title: "Trust Center",
  description:
    "Security controls, SSRF egress isolation, pre-persistence secret redaction, and retention schedules for Website Audit.",
  alternates: { canonical: "/trust" },
};

const TRUST_PILLARS = [
  {
    label: "Execution Sandbox",
    value: "Read-only worker-public",
    sub: "cap_drop: ALL with zero DB, S3, or encryption keys mounted",
  },
  {
    label: "SSRF Defense",
    value: "worker_net + egress-proxy",
    sub: "DNS-pinning proxy blocking RFC1918, loopback, and 169.254.169.254",
  },
  {
    label: "Secret Redaction",
    value: "Pre-Storage [REDACTED]",
    sub: "Bearer tokens, cookies, and auth headers masked in memory",
  },
  {
    label: "Target Authorization",
    value: "DNS TXT / .well-known",
    sub: "Exact-hostname ownership challenge required for deep scans",
  },
] as const;

const GOVERNANCE_DOCS = [
  {
    href: "/trust/security",
    title: "Security Architecture & Topology",
    meta: "RLS · Egress · Caps",
    description: "Tenant isolation boundaries, container hardening, and bounded resource ceilings.",
  },
  {
    href: "/privacy",
    title: "Privacy Policy & DPA",
    meta: "DPDP & GDPR aligned",
    description: "Pre-persistence redaction, retention TTLs, and data subject deletion controls.",
  },
  {
    href: "/terms",
    title: "Terms & Responsible Use",
    meta: "v2.1 · Effective 2026-11-01",
    description: "Authorized scanning rules, prohibited conduct, and deterministic crawl caps.",
  },
] as const;

const RETENTION_ROWS = [
  {
    cls: "Worker Scratch Buffers",
    ttl: "0s post-run",
    method: "Ephemeral tmpfs teardown per container lifecycle",
  },
  {
    cls: "Sanitized Finding Evidence",
    ttl: "Workspace retention policy",
    method: "Redacted inline prior to PostgreSQL & S3 storage",
  },
  {
    cls: "Frozen PDF Reports",
    ttl: "Immutable snapshot",
    method: "SHA-256 digest verified (X-Report-SHA256)",
  },
  {
    cls: "Guest Shared Reports",
    ttl: "Expiring TTL + optional passphrase",
    method: "Auto-expired & revocable share token",
  },
] as const;

export default function TrustCenterPage() {
  return (
    <PublicShell>
      {/* Hero Header Stage */}
      <div className="relative overflow-x-clip border-b border-subtle">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hero-blueprint-grid [mask-image:radial-gradient(ellipse_90%_80%_at_50%_10%,#000_55%,transparent_100%)]"
        />
        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-tag bg-status-verified-bg border border-status-verified-border text-[11.5px] font-medium text-status-verified-fg">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Trust Center &amp; Responsible Auditing</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,3.8vw,3.1rem)] font-semibold text-ink-primary tracking-[-0.03em] leading-[1.08] max-w-[24ch]">
            Security, privacy, and honest scope boundaries.
          </h1>
          <p className="text-[15.5px] sm:text-[16.5px] text-ink-secondary max-w-[62ch] leading-[1.6]">
            Website Audit isolates untrusted target inspection inside read-only worker containers, strips sensitive credentials before storage, and keeps unexecuted checks explicitly marked Not tested.
          </p>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 space-y-14">
        {/* 4-Pillar Hairline Grid */}
        <section aria-label="Verified security pillars">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-subtle border border-subtle rounded-inner overflow-hidden">
            {TRUST_PILLARS.map((pillar) => (
              <div key={pillar.label} className="bg-rail p-5 sm:p-6 space-y-2">
                <div className="section-label">{pillar.label}</div>
                <div className="font-display text-[17px] font-semibold text-ink-primary">
                  {pillar.value}
                </div>
                <p className="text-[13px] text-ink-secondary leading-[1.55]">{pillar.sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Governance Hub & Data Lifecycle */}
        <section className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-8 lg:gap-10 items-start">
          <nav aria-label="Governance documents" className="space-y-3">
            <div className="section-label">Governance documents</div>
            <div className="space-y-2.5">
              {GOVERNANCE_DOCS.map((doc) => (
                <Link
                  key={doc.href}
                  href={doc.href}
                  className="glass-instrument block rounded-inner p-4 hover:bg-sheet hover:border-strong transition-colors duration-quick space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14.5px] font-semibold text-ink-primary">
                      {doc.title}
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted">{doc.meta}</div>
                  <p className="text-[12.5px] text-ink-secondary leading-[1.5]">
                    {doc.description}
                  </p>
                </Link>
              ))}
            </div>
          </nav>

          <article className="rounded-inner border border-subtle bg-rail p-5 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-subtle">
              <div className="space-y-1">
                <div className="section-label">Artifact lifecycle</div>
                <h2 className="font-display text-[22px] font-semibold text-ink-primary">
                  Data Custody &amp; Retention Schedule
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-tag bg-code border border-subtle font-mono text-[11.5px] text-ink-secondary">
                <LockKeyhole className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                <span>FORCE ROW LEVEL SECURITY</span>
              </span>
            </div>

            <p className="text-[14.5px] text-ink-secondary leading-[1.65] max-w-[66ch]">
              Only the minimum telemetry required to verify domain ownership, run bounded passive checks, and render redacted remediation diffs is retained. Sensitive headers and tokens are scrubbed in memory prior to database or object-storage persistence.
            </p>

            <div className="rounded-control border border-subtle bg-code overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-subtle text-[11.5px] font-mono uppercase tracking-wider text-ink-muted bg-code-head">
                    <th className="py-3 px-4 font-medium">Artifact Class</th>
                    <th className="py-3 px-4 font-medium">Retention</th>
                    <th className="py-3 px-4 font-medium">Handling</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle text-[13px]">
                  {RETENTION_ROWS.map((row) => (
                    <tr key={row.cls}>
                      <td className="py-3.5 px-4 font-medium text-ink-primary">{row.cls}</td>
                      <td className="py-3.5 px-4 font-mono text-[12px] text-accent">{row.ttl}</td>
                      <td className="py-3.5 px-4 text-ink-secondary">{row.method}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </section>
      </div>
    </PublicShell>
  );
}
