import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileLock2 } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";

export const metadata: Metadata = {
  title: "Privacy Policy & DPA",
  description:
    "Pre-persistence secret redaction, tenant data isolation, retention schedules, and workspace deletion controls.",
  alternates: { canonical: "/privacy" },
};

const RETENTION_SCHEDULE = [
  { cls: "Worker Scratch Buffers", scope: "Ephemeral tmpfs HTTP payloads", retention: "0s (teardown on exit)" },
  { cls: "Sanitized Evidence", scope: "Redacted DOM & response headers", retention: "Workspace retention policy" },
  { cls: "Secret Vault / Connectors", scope: "Encrypted integration credentials", retention: "Purged on disconnect" },
  { cls: "Audit & Access Logs", scope: "Actor, action, request ID", retention: "Workspace audit history" },
] as const;

const SECTIONS = [
  {
    id: "sec-01",
    num: "01",
    title: "Data Controller & Tenant Isolation",
    body: "Website Audit processes workspace account metadata to authenticate principals and stores customer-initiated scan telemetry isolated per workspace via PostgreSQL FORCE ROW LEVEL SECURITY.",
  },
  {
    id: "sec-02",
    num: "02",
    title: "Personal & Account Telemetry",
    body: "We collect only the minimum personal metadata required for authentication and workspace RBAC: email address, membership role, and session security events. Zero third-party advertising trackers are embedded.",
  },
  {
    id: "sec-03",
    num: "03",
    title: "Pre-Persistence Secret Redaction",
    body: "Authorization headers, Set-Cookie credentials, Bearer tokens, API keys, and sensitive PII patterns are masked inline with [REDACTED] in worker memory before any artifact is written to PostgreSQL or object storage.",
  },
  {
    id: "sec-04",
    num: "04",
    title: "AI Remediation Flag & Boundary",
    body: "AI remediation is disabled by default (AI_ENABLED=false). When explicitly enabled in an authorized deployment, only pre-sanitized finding summaries are processed—never raw secrets or unredacted captures.",
  },
  {
    id: "sec-05",
    num: "05",
    title: "Frozen PDF Reports & Share Links",
    body: "Exported PDF snapshots compute and expose immutable SHA-256 checksums (X-Report-SHA256). Guest share links support expiration TTLs, revocation, and optional passphrase verification.",
  },
  {
    id: "sec-06",
    num: "06",
    title: "Workspace Erasure & Deletion",
    body: "Workspace Owners can initiate full workspace deletion from Workspace Settings, generating a SHA-256 deletion tombstone receipt once tenant records are removed.",
  },
] as const;

export default function PrivacyPage() {
  return (
    <PublicShell>
      <div className="relative overflow-x-clip border-b border-subtle">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hero-blueprint-grid [mask-image:radial-gradient(ellipse_90%_80%_at_50%_10%,#000_55%,transparent_100%)]"
        />
        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-tag bg-status-verified-bg border border-status-verified-border text-[11.5px] font-medium text-status-verified-fg">
            <FileLock2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Privacy Policy &amp; Data Processing Addendum</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,3.8vw,3.1rem)] font-semibold text-ink-primary tracking-[-0.03em] leading-[1.08] max-w-[26ch]">
            Pre-persistence redaction and strict tenant data isolation.
          </h1>
          <p className="text-[15.5px] sm:text-[16.5px] text-ink-secondary max-w-[62ch] leading-[1.6]">
            How workspace metadata, sanitized scan evidence, and frozen PDF artifacts are handled across the Website Audit platform.
          </p>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-10 items-start">
        <aside
          aria-label="Privacy and DPA sections"
          className="lg:sticky lg:top-24 glass-instrument rounded-inner p-3 space-y-1"
        >
          <div className="section-label px-2.5 py-1.5 border-b border-subtle mb-1">Contents</div>
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="flex items-start gap-2 min-h-[40px] lg:min-h-[34px] py-1.5 px-2.5 rounded-control text-[13px] text-ink-secondary hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
            >
              <span className="font-mono text-[11.5px] text-accent mt-0.5 shrink-0">{s.num}</span>
              <span>{s.title}</span>
            </a>
          ))}
        </aside>

        <article className="space-y-8 max-w-[68ch]">
          <div className="rounded-inner border border-subtle bg-code overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-[11.5px] font-mono uppercase tracking-wider text-ink-muted bg-code-head">
                  <th className="py-3 px-4 font-medium">Artifact Class</th>
                  <th className="py-3 px-4 font-medium">Data Scope</th>
                  <th className="py-3 px-4 font-medium">Custody &amp; Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-[13px]">
                {RETENTION_SCHEDULE.map((row) => (
                  <tr key={row.cls}>
                    <td className="py-3.5 px-4 text-ink-primary font-medium">{row.cls}</td>
                    <td className="py-3.5 px-4 text-ink-secondary">{row.scope}</td>
                    <td className="py-3.5 px-4 font-mono text-[12px] text-accent">{row.retention}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-inner border border-subtle bg-rail divide-y divide-subtle">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="p-5 sm:p-7 space-y-2.5 scroll-mt-24">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[12px] px-2 py-0.5 rounded-tag bg-code border border-subtle text-accent">
                    {s.num}
                  </span>
                  <h2 className="font-display text-[19px] font-semibold text-ink-primary">
                    {s.title}
                  </h2>
                </div>
                <p className="text-[14.5px] text-ink-secondary leading-[1.7]">{s.body}</p>
              </section>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2 text-[13.5px]">
            <Link href="/terms" className="text-accent font-medium hover:underline underline-offset-4 min-h-[36px] inline-flex items-center">
              Terms &amp; Responsible Use
            </Link>
            <Link href="/trust/security" className="text-ink-secondary hover:text-ink-primary min-h-[36px] inline-flex items-center">
              Security Architecture
            </Link>
          </div>
        </article>
      </div>
    </PublicShell>
  );
}
