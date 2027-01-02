import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Scale } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";

export const metadata: Metadata = {
  title: "Terms & Responsible Use",
  description:
    "Responsible auditing rules, domain ownership verification requirements, and bounded execution limits.",
  alternates: { canonical: "/terms" },
};

const SECTIONS = [
  {
    id: "sec-01",
    num: "01",
    title: "Scope of Service",
    body: "Website Audit executes bounded passive surface inspection and optional verified deep auditing. Public Mode runs deterministic HTTP, TLS, DNS, Playwright rendering, SEO, and offline axe-core DOM checks.",
  },
  {
    id: "sec-02",
    num: "02",
    title: "Authorized Testing & Domain Proof",
    body: "Deep Technical Audits require exact-host ownership verification via a DNS TXT record or /.well-known/website-audit/<token> challenge prior to execution. Verification binds strictly to the verified hostname and never inherits wildcard subdomains automatically.",
  },
  {
    id: "sec-03",
    num: "03",
    title: "Prohibited Conduct",
    body: "Denial-of-Service, volumetric load-stressing, credential stuffing, unauthorized lateral probing, or targeting private RFC1918/metadata IP ranges is strictly prohibited and triggers immediate workspace suspension or key revocation.",
  },
  {
    id: "sec-04",
    num: "04",
    title: "Bounded Resource Ceilings & Fair Use",
    body: "Every audit run enforces deterministic ceilings: maximum 100 pages, crawl depth 4 per active profile snapshot, 500 outbound requests, 5 MiB response body cap, and 15-minute wall-clock timeout.",
  },
  {
    id: "sec-05",
    num: "05",
    title: "No Security or WCAG Certification",
    body: "Automated findings and Posture Index scores are engineering diagnostic aids, not legal certifications of security or formal WCAG 2.2 AA compliance. Checks that cannot execute remain explicitly labeled Not tested.",
  },
  {
    id: "sec-06",
    num: "06",
    title: "Audit Logs & Operational Records",
    body: "Workspace actions, verification attempts, report downloads, and share-link lifecycle events are recorded in workspace audit logs for operational accountability.",
  },
] as const;

export default function TermsPage() {
  return (
    <PublicShell>
      <div className="relative overflow-x-clip border-b border-subtle">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hero-blueprint-grid [mask-image:radial-gradient(ellipse_90%_80%_at_50%_10%,#000_55%,transparent_100%)]"
        />
        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 space-y-4">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-tag bg-elevated border border-subtle font-mono text-[11.5px] text-ink-secondary">
            <Scale className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
            <span>Version 2.1 · Effective 2026-11-01</span>
          </div>
          <h1 className="font-display text-[clamp(2rem,3.8vw,3.1rem)] font-semibold text-ink-primary tracking-[-0.03em] leading-[1.08] max-w-[24ch]">
            Terms of Service &amp; Responsible-Use Policy
          </h1>
          <p className="text-[15.5px] sm:text-[16.5px] text-ink-secondary max-w-[62ch] leading-[1.6]">
            Rules governing bounded public surface inspection, target ownership verification, and non-destructive resource ceilings.
          </p>
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-10 items-start">
        <aside
          aria-label="Terms sections"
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

        <article className="space-y-6 max-w-[68ch]">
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
                <p className="text-[14.5px] text-ink-secondary leading-[1.7]">
                  {s.id === "sec-02" ? (
                    <>
                      Deep Technical Audits require exact-host ownership verification via a DNS TXT record or{" "}
                      <span className="font-mono text-[13px] text-ink-primary">
                        /.well-known/website-audit/&lt;token&gt;
                      </span>{" "}
                      challenge prior to execution. Verification binds strictly to the verified hostname and never inherits wildcard subdomains automatically.
                    </>
                  ) : (
                    s.body
                  )}
                </p>
              </section>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2 text-[13.5px]">
            <Link href="/privacy" className="text-accent font-medium hover:underline underline-offset-4 min-h-[36px] inline-flex items-center">
              Read Privacy Policy &amp; DPA
            </Link>
            <Link href="/trust" className="text-ink-secondary hover:text-ink-primary min-h-[36px] inline-flex items-center">
              Back to Trust Center
            </Link>
          </div>
        </article>
      </div>
    </PublicShell>
  );
}
