import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/shells/public-shell";

const TRUST_PILLARS = [
  { label: "Encryption", value: "TLS 1.3 & AES-256", sub: "Envelope KMS per tenant" },
  { label: "Sandboxing", value: "Ephemeral Micro-VMs", sub: "Destroyed after each run" },
  { label: "Redaction", value: "Zero Raw Secrets", sub: "Tokens masked pre-storage" },
  { label: "Authorization", value: "DNS / HTTP Proof", sub: "Mandatory for deep scans" },
] as const;

const RETENTION_ROWS = [
  { cls: "Ephemeral Worker Containers", ttl: "0s post-run", method: "Immediate teardown" },
  { cls: "Sanitized Finding Evidence", ttl: "90 days default (configurable 30–365d)", method: "Cryptographic erasure" },
  { cls: "Guest Shared Reports", ttl: "Custom (max 7d)", method: "Auto-revoked link" },
] as const;

export default function TrustCenterPage() {
  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 space-y-10">
        <header className="space-y-2 pb-6 border-b border-subtle">
          <div className="section-label">Trust center &amp; compliance</div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold text-ink-primary tracking-[-0.03em]">
            Security, Privacy &amp; Responsible Auditing
          </h1>
          <p className="text-[14.5px] text-ink-secondary max-w-[65ch] leading-relaxed">
            Ephemeral isolated scan sandboxes, cryptographic secret redaction, and transparent data retention commitments.
          </p>
        </header>

        <section
          aria-label="Security commitments"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-subtle pb-8 gap-6"
        >
          {TRUST_PILLARS.map((card) => (
            <div key={card.label} className="space-y-1">
              <div className="section-label">{card.label}</div>
              <div className="text-[16px] font-semibold text-ink-primary">{card.value}</div>
              <div className="text-[13px] text-ink-secondary">{card.sub}</div>
            </div>
          ))}
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-10 items-start">
          <nav aria-label="Governance documents" className="space-y-1 lg:border-r lg:border-subtle lg:pr-6">
            <div className="section-label pb-2 border-b border-subtle mb-2">Governance documents</div>
            <Link
              href="/privacy"
              className="flex items-center justify-between min-h-[44px] sm:min-h-[36px] py-2 px-2.5 rounded-[6px] hover:bg-interactive text-[13.5px] text-ink-primary transition-colors duration-quick"
            >
              <span>Privacy Policy &amp; DPA</span>
              <span className="text-[12px] text-ink-muted tabular-nums">v2.4</span>
            </Link>
            <Link
              href="/terms"
              className="flex items-center justify-between min-h-[44px] sm:min-h-[36px] py-2 px-2.5 rounded-[6px] hover:bg-interactive text-[13.5px] text-ink-primary transition-colors duration-quick"
            >
              <span>Terms &amp; Responsible Use</span>
              <span className="text-[12px] text-ink-muted tabular-nums">v2.1</span>
            </Link>
            <Link
              href="/trust/security"
              className="flex items-center justify-between min-h-[44px] sm:min-h-[36px] py-2 px-2.5 rounded-[6px] hover:bg-interactive text-[13.5px] font-medium text-accent transition-colors duration-quick"
            >
              <span>Security Architecture &amp; Subprocessors</span>
            </Link>
          </nav>

          <article className="space-y-6 max-w-[65ch]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-subtle">
              <div>
                <h2 className="text-[19px] font-semibold text-ink-primary">
                  Privacy Policy &amp; Data Lifecycle
                </h2>
                <div className="text-[12.5px] text-ink-muted mt-0.5 tabular-nums">
                  Effective 2026-11-01 · SHA-256 verified
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-[4px] bg-status-verified-bg border border-status-verified-border text-[11.5px] font-medium text-status-verified-fg">
                Current Version
              </span>
            </div>

            <p className="text-[14.5px] text-ink-secondary leading-[1.65]">
              Website Audit processes only the minimum telemetry required to verify domain ownership, execute authorized security checks, and render sanitized remediation evidence. All bearer tokens, session cookies, and private credentials encountered during scans are redacted in memory before persistent storage.
            </p>

            <div className="border-t border-subtle overflow-x-auto">
              <table className="w-full min-w-[460px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-subtle text-[12px] text-ink-muted">
                    <th className="py-3 pr-4 font-semibold">Artifact Class</th>
                    <th className="py-3 pr-4 font-semibold">Retention TTL</th>
                    <th className="py-3 font-semibold">Deletion Method</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle text-[13.5px] tabular-nums">
                  {RETENTION_ROWS.map((row) => (
                    <tr key={row.cls}>
                      <td className="py-3 pr-4 text-ink-primary">{row.cls}</td>
                      <td className="py-3 pr-4 text-ink-secondary">{row.ttl}</td>
                      <td className="py-3 text-ink-secondary">{row.method}</td>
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
