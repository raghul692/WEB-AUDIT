import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/shells/public-shell";

const RETENTION_SCHEDULE = [
  { cls: "Worker Scratch Dumps", scope: "Raw HTTP buffers", retention: "Purged Immediately (0s)" },
  { cls: "Sanitized Evidence", scope: "Redacted DOM & headers", retention: "90 days default (configurable 30–365d)" },
  { cls: "KMS Connector Secrets", scope: "Opaque envelope refs", retention: "Destroyed on Disconnect" },
  { cls: "Audit & Access Logs", scope: "Actor, action, request ID", retention: "365 days (tamper-evident)" },
] as const;

const SECTIONS = [
  {
    id: "sec-01",
    num: "01.",
    title: "Data Controller & Processing Scope",
    body: "Website Audit processes workspace account metadata as Data Fiduciary/Controller and processes customer-initiated scan telemetry strictly as Data Processor under this DPA. All primary storage enforces PostgreSQL Row-Level Security isolation.",
  },
  {
    id: "sec-02",
    num: "02.",
    title: "Personal & Telemetry Data",
    body: "We collect only the minimum personal data required to authenticate principals and route security alerts: verified work email, RBAC role, and workspace membership metadata. Zero third-party behavioral ad-tech trackers are embedded.",
  },
  {
    id: "sec-03",
    num: "03.",
    title: "Pre-Persistence Secret Redaction",
    body: "Authorization headers, Set-Cookie credentials, Bearer tokens, API keys, and sensitive PII patterns are masked with [REDACTED] inside isolated worker memory before any artifact reaches database or object storage.",
  },
  {
    id: "sec-04",
    num: "04.",
    title: "AI Advisory Zero-Training Boundary",
    body: "Optional AI remediation guidance processes only already-sanitized finding summaries. Customer code, credentials, and findings are never used to train external foundation models.",
  },
  {
    id: "sec-05",
    num: "05.",
    title: "Retention TTL Schedule",
    body: "Artifacts automatically expire according to the workspace retention policy shown above, and deleting a connector immediately purges its KMS envelope reference.",
  },
  {
    id: "sec-06",
    num: "06.",
    title: "DPDP & GDPR Data Subject Rights",
    body: "Workspace Owners and Admins can export tamper-evident logs or request cryptographic erasure of tenant records at any time via dpo@website-audit.dev.",
  },
] as const;

export default function PrivacyPage() {
  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-10 items-start">
        <aside
          aria-label="Privacy and DPA sections"
          className="lg:sticky lg:top-20 lg:border-r lg:border-subtle lg:pr-6 space-y-1"
        >
          <div className="section-label pb-2 border-b border-subtle mb-2">Privacy &amp; DPA sections</div>
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="flex items-start min-h-[44px] sm:min-h-[32px] py-1.5 px-2 rounded-[4px] text-[13px] text-ink-secondary hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
            >
              <span className="text-ink-muted mr-1.5 tabular-nums shrink-0">{s.num} </span>
              <span>{s.title}</span>
            </a>
          ))}
        </aside>

        <article className="space-y-8 max-w-[65ch]">
          <header className="pb-6 border-b border-subtle space-y-2">
            <div className="section-label">Privacy &amp; DPA · India DPDP &amp; EU GDPR Aligned</div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold text-ink-primary tracking-[-0.03em]">
              Privacy Policy &amp; Data Processing Addendum
            </h1>
            <p className="text-[14.5px] text-ink-secondary leading-relaxed">
              Pre-persistence secret redaction, strict AI zero-training boundaries, and tenant-isolated retention guarantees.
            </p>
          </header>

          <div className="border-y border-subtle overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-[12px] text-ink-muted">
                  <th className="py-3 pr-4 font-semibold">Artifact Class</th>
                  <th className="py-3 pr-4 font-semibold">Data Scope</th>
                  <th className="py-3 font-semibold">Custody &amp; Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-[13.5px] tabular-nums">
                {RETENTION_SCHEDULE.map((row) => (
                  <tr key={row.cls}>
                    <td className="py-3 pr-4 text-ink-primary font-medium">{row.cls}</td>
                    <td className="py-3 pr-4 text-ink-secondary">{row.scope}</td>
                    <td className="py-3 text-ink-secondary">{row.retention}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-subtle">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="space-y-2 scroll-mt-20 py-6 first:pt-0">
                <h2 className="text-[17px] font-semibold text-ink-primary">
                  <span className="text-accent mr-2 tabular-nums">{s.num} </span>
                  {s.title}
                </h2>
                <p className="text-[14.5px] text-ink-secondary leading-[1.68]">{s.body}</p>
              </section>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2 text-[13.5px]">
            <Link href="/terms" className="text-accent hover:underline underline-offset-4 min-h-[32px] inline-flex items-center">
              Terms &amp; Responsible Use
            </Link>
            <Link href="/trust/security" className="text-ink-secondary hover:text-ink-primary min-h-[32px] inline-flex items-center">
              Security Architecture
            </Link>
          </div>
        </article>
      </div>
    </PublicShell>
  );
}
