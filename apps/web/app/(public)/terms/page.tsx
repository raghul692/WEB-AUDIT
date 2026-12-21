import React from "react";
import Link from "next/link";
import { PublicShell } from "@/components/shells/public-shell";

const SECTIONS = [
  {
    id: "sec-01",
    num: "01.",
    title: "Scope of Service",
    body: "Website Audit provides deterministic passive surface inspection and authorized deep infrastructure auditing. Public Mode executes strictly bounded HTTP, TLS, DNS, Playwright UX, SEO, and WCAG DOM checks.",
  },
  {
    id: "sec-02",
    num: "02.",
    title: "Authorized Testing & Domain Proof",
    body: "Deep Technical Audits require exact-host ownership verification via a DNS TXT record or /.well-known/website-audit/<token> challenge prior to execution. Verification binds strictly to the verified hostname and never inherits wildcard subdomains automatically.",
  },
  {
    id: "sec-03",
    num: "03.",
    title: "Prohibited Conduct",
    body: "Denial-of-Service, volumetric load-stressing, credential stuffing, unauthorized lateral probing, or targeting private RFC1918/metadata IP ranges constitutes a material breach and triggers immediate API key revocation.",
  },
  {
    id: "sec-04",
    num: "04.",
    title: "Bounded Resource Ceilings & Fair Use",
    body: "Every audit run enforces deterministic ceilings: maximum 100 pages, crawl depth per active profile snapshot (note: Master Spec Section II.J cites 3; Table VI/runtime config cites 4), 500 outbound requests, 5 MiB response body cap, and 15-minute wall-clock timeout.",
  },
  {
    id: "sec-05",
    num: "05.",
    title: "No Security or WCAG Certification",
    body: "Automated findings and scores are engineering diagnostic aids, not legal certifications of security or full WCAG 2.2 AA conformance. Checks that cannot execute are explicitly flagged Not tested.",
  },
  {
    id: "sec-06",
    num: "06.",
    title: "Governing Law & Dispute Resolution",
    body: "These terms are governed by applicable commercial law with immutable workspace audit logs serving as the primary operational record.",
  },
] as const;

export default function TermsPage() {
  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-10 items-start">
        <aside
          aria-label="Terms sections"
          className="lg:sticky lg:top-20 lg:border-r lg:border-subtle lg:pr-6 space-y-1"
        >
          <div className="section-label pb-2 border-b border-subtle mb-2">Sections</div>
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="flex items-start min-h-[44px] sm:min-h-[32px] py-1.5 px-2 rounded-[4px] text-[13px] text-ink-secondary hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
            >
              <span className="text-ink-muted mr-1.5 tabular-nums shrink-0">{s.num}</span>
              <span>{s.title}</span>
            </a>
          ))}
        </aside>

        <article className="space-y-8 max-w-[65ch]">
          <header className="pb-6 border-b border-subtle space-y-2">
            <div className="section-label tabular-nums">Version 2.1 · Effective 2026-11-01</div>
            <h1 className="text-[28px] sm:text-[32px] font-semibold text-ink-primary tracking-[-0.03em]">
              Terms of Service &amp; Responsible-Use Policy
            </h1>
            <p className="text-[14.5px] text-ink-secondary leading-relaxed">
              Rules governing bounded public observation, domain ownership proof, and non-destructive scanning ceilings.
            </p>
          </header>

          <div className="divide-y divide-subtle">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="space-y-2 scroll-mt-20 py-6 first:pt-0">
                <h2 className="text-[17px] font-semibold text-ink-primary">
                  <span className="text-accent mr-2 tabular-nums">{s.num}</span>
                  {s.title}
                </h2>
                <p className="text-[14.5px] text-ink-secondary leading-[1.68]">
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
            <Link href="/privacy" className="text-accent hover:underline underline-offset-4 min-h-[32px] inline-flex items-center">
              Read Privacy Policy &amp; DPA
            </Link>
            <Link href="/trust" className="text-ink-secondary hover:text-ink-primary min-h-[32px] inline-flex items-center">
              Trust Center
            </Link>
          </div>
        </article>
      </div>
    </PublicShell>
  );
}
