import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/shells/public-shell";

const ARCHITECTURE_LAYERS = [
  {
    layer: "1. Tenant Isolation",
    control: "PostgreSQL Row-Level Security (RLS)",
    detail:
      "Every tenant-scoped query enforces SET LOCAL app.workspace_id inside an explicit transaction boundary. Cross-workspace resource IDs return 404.",
  },
  {
    layer: "2. Egress Defense",
    control: "DNS-Pinning SSRF Proxy (worker_net)",
    detail:
      "All worker HTTP clients resolve and validate IP addresses at every redirect hop, rejecting RFC1918, loopback, link-local, and cloud metadata 169.254.169.254.",
  },
  {
    layer: "3. Execution Ceiling",
    control: "Deterministic Budget Enforcer",
    detail:
      "Public scans enforce profile-configured caps: max 100 pages, crawl depth 4 (note: Master Spec Section II.J cites 3; Table VI/runtime config cites 4), max 500 requests, 5 MiB payload caps, per-host concurrency 2, and 15-minute wall-clock timeout.",
  },
  {
    layer: "4. Secret Custody",
    control: "KMS Envelope + Pre-Persistence Redaction",
    detail:
      "OAuth tokens and DB probe strings are encrypted with AES-256 envelope keys. Evidence payloads redact Bearer tokens, cookies, API keys, and PII before storage.",
  },
] as const;

const SUBPROCESSORS = [
  { name: "Primary Cloud Compute & DB", region: "ap-south-1 (Mumbai)", purpose: "Core API, PostgreSQL RLS, Redis queue" },
  { name: "Isolated Worker Pool", region: "ap-south-1 (Ephemeral)", purpose: "Non-root Playwright & audit engines" },
  { name: "Artifact Object Storage", region: "ap-south-1 (Encrypted)", purpose: "Frozen SHA-256 PDF reports & sanitized evidence" },
] as const;

export default function SecurityArchitecturePage() {
  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 space-y-10">
        <header className="space-y-3 pb-6 border-b border-subtle">
          <div className="section-label">Security architecture</div>
          <h1 className="text-[28px] sm:text-[32px] font-semibold text-ink-primary tracking-[-0.03em] max-w-[30ch]">
            Engineered for tenant isolation, bounded execution, and zero secret exposure
          </h1>
          <p className="text-[14.5px] text-ink-secondary max-w-[65ch] leading-relaxed">
            Every audit executes inside ephemeral non-root sandboxes behind a DNS-pinning egress proxy, with PostgreSQL Row-Level Security and KMS envelope encryption.
          </p>
        </header>

        <section
          aria-label="Key architectural specifications"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pb-8 border-b border-subtle"
        >
          <div>
            <div className="section-label">Primary residency</div>
            <div className="text-[14.5px] font-semibold text-ink-primary mt-1">ap-south-1 (Mumbai)</div>
          </div>
          <div>
            <div className="section-label">Tenant isolation</div>
            <div className="text-[14.5px] font-semibold text-ink-primary mt-1">PostgreSQL RLS</div>
          </div>
          <div>
            <div className="section-label">Secret custody</div>
            <div className="text-[14.5px] font-semibold text-ink-primary mt-1">KMS Envelope (AES-256)</div>
          </div>
          <div>
            <div className="section-label">Disclosure</div>
            <div className="font-mono text-[13px] text-accent mt-1">security@website-audit.dev</div>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-[18px] font-semibold text-ink-primary">Architectural Defense Matrix</h2>
          <div className="divide-y divide-subtle border-y border-subtle">
            {ARCHITECTURE_LAYERS.map((item) => (
              <div
                key={item.layer}
                className="py-5 grid grid-cols-1 lg:grid-cols-[22fr_28fr_50fr] gap-3 items-baseline"
              >
                <div className="text-[13px] font-semibold text-accent">{item.layer}</div>
                <div className="text-[14.5px] font-semibold text-ink-primary">{item.control}</div>
                <p className="text-[14px] text-ink-secondary leading-[1.6] max-w-[65ch]">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-[18px] font-semibold text-ink-primary">
              Subprocessor &amp; Infrastructure Registry
            </h2>
            <Link
              href="/trust"
              className="text-[13.5px] text-accent hover:underline underline-offset-4 min-h-[32px] inline-flex items-center"
            >
              Back to Trust Center
            </Link>
          </div>
          <div className="border-y border-subtle overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-[12px] text-ink-muted">
                  <th className="py-3 pr-4 font-semibold">Entity / Component</th>
                  <th className="py-3 pr-4 font-semibold">Data Region</th>
                  <th className="py-3 font-semibold">Processing Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-[13.5px]">
                {SUBPROCESSORS.map((row) => (
                  <tr key={row.name}>
                    <td className="py-3 pr-4 font-medium text-ink-primary">{row.name}</td>
                    <td className="py-3 pr-4 text-ink-secondary">{row.region}</td>
                    <td className="py-3 text-ink-secondary">{row.purpose}</td>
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
