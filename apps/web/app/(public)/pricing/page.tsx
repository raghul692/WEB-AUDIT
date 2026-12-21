"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";
import { Tabs } from "@/components/ui/tabs";

interface PlanTier {
  readonly id: string;
  readonly name: string;
  readonly monthlyInr: number;
  readonly summary: string;
  readonly features: readonly string[];
  readonly ctaLabel: string;
  readonly ctaHref: string;
  readonly featured?: boolean;
}

const GST_RATE = 0.18;

const PLANS: readonly PlanTier[] = [
  {
    id: "sandbox",
    name: "Free / Sandbox",
    monthlyInr: 0,
    summary: "Evaluate passive surface checks on a single public target.",
    features: [
      "10 monthly scans · 1 worker slot",
      "1 monitored project · Public Mode",
      "7-day sanitized evidence retention",
    ],
    ctaLabel: "Start in Sandbox",
    ctaHref: "/register",
  },
  {
    id: "pro",
    name: "Pro Workspace",
    monthlyInr: 14900,
    summary: "Deep authenticated audits, CI/CD gates, and frozen PDF reports.",
    features: [
      "150 monthly scans · 2 parallel workers",
      "10 projects · Deep Audit + Auth Mode",
      "365-day tamper-evident audit log",
    ],
    ctaLabel: "Start Pro Trial",
    ctaHref: "/register",
    featured: true,
  },
  {
    id: "team",
    name: "Team & Agency",
    monthlyInr: 39900,
    summary: "Multi-tenant client isolation, custom share TTLs, and 5 parallel workers.",
    features: [
      "600 monthly scans · 5 parallel workers",
      "40 projects · Strict tenant workspace isolation",
      "Passphrase-gated guest reports",
    ],
    ctaLabel: "Upgrade to Team",
    ctaHref: "/dashboard/billing",
  },
];

const MATRIX_ROWS = [
  { cap: "Monthly Scan Runs", free: "10", pro: "150", team: "600" },
  { cap: "Parallel Worker Slots", free: "1", pro: "2", team: "5" },
  { cap: "Deep Authenticated Mode", free: "—", pro: "Included", team: "Included" },
  { cap: "Frozen PDF + SHA-256 Reports", free: "Watermarked", pro: "Included", team: "Custom Brand" },
  { cap: "Passphrase Guest Share Links", free: "—", pro: "7-day TTL", team: "Custom TTL" },
  { cap: "Strict Tenant Workspace Isolation", free: "Included", pro: "Included", team: "Included" },
] as const;

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export default function PricingPage() {
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const isAnnual = billingCycle === "annual";

  function getBaseMonthly(monthly: number): number {
    if (monthly === 0) return 0;
    return isAnnual ? Math.round(monthly * 0.85) : monthly;
  }

  function getTotalInclGst(monthly: number): number {
    const base = getBaseMonthly(monthly);
    return Math.round(base * (1 + GST_RATE));
  }

  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 space-y-12">
        <header className="space-y-4">
          <div className="section-label">Transparent capacity &amp; worker slots</div>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 flex-1 min-w-0">
              <h1 className="text-[28px] sm:text-[34px] font-semibold text-ink-primary tracking-tight text-balance">
                Predictable pricing for security teams
              </h1>
              <p className="text-sm text-ink-secondary leading-relaxed max-w-2xl">
                Every plan includes deterministic retesting, sanitized evidence wells, and full audit logging. All paid tiers show both base pricing and exact GST-inclusive monthly totals upfront.
              </p>
            </div>

            <Tabs
              ariaLabel="Billing cycle"
              idPrefix="pricing-cycle"
              options={[
                { value: "monthly" as const, label: "Monthly" },
                { value: "annual" as const, label: "Annual", badge: "-15%" },
              ]}
              value={billingCycle}
              onChange={setBillingCycle}
            />
          </div>
        </header>

        {/* Plan Cards */}
        <section
          id="pricing-tiers-panel"
          role="tabpanel"
          aria-labelledby={isAnnual ? "pricing-cycle-tab-annual" : "pricing-cycle-tab-monthly"}
          className="grid grid-cols-1 md:grid-cols-3 gap-5"
        >
          {PLANS.map((plan) => {
            const base = getBaseMonthly(plan.monthlyInr);
            const total = getTotalInclGst(plan.monthlyInr);
            const isPaid = plan.monthlyInr > 0;

            return (
              <div
                key={plan.id}
                className={`rounded-[10px] p-6 flex flex-col justify-between gap-6 border ${
                  plan.featured ? "bg-sheet border-accent-border" : "bg-rail border-subtle"
                }`}
              >
                <div className="space-y-4">
                  <h2 className="text-[17px] font-semibold text-ink-primary">{plan.name}</h2>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
                      <span className="text-[30px] font-semibold text-ink-primary tracking-[-0.02em]">
                        {formatInr(base)}
                      </span>
                      <span className="text-[13px] text-ink-muted">
                        / mo{isPaid ? " + 18% GST" : ""}
                      </span>
                    </div>
                    {isPaid ? (
                      <p className="text-[12.5px] text-ink-secondary tabular-nums">
                        {formatInr(total)} / mo incl. GST
                        {isAnnual ? " · billed annually" : ""}
                      </p>
                    ) : (
                      <p className="text-[12.5px] text-ink-muted">No GST · No card required</p>
                    )}
                  </div>

                  <p className="text-[13.5px] text-ink-secondary leading-relaxed">{plan.summary}</p>
                  <ul className="space-y-2.5 pt-3 border-t border-subtle">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-[13.5px] text-ink-primary">
                        <Check
                          className="w-4 h-4 text-status-verified-fg shrink-0 mt-0.5"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={plan.ctaHref}
                  className={`h-9 min-h-[44px] sm:min-h-[36px] rounded-[6px] text-[13.5px] font-semibold inline-flex items-center justify-center transition-colors duration-quick ${
                    plan.featured
                      ? "bg-action text-action-ink hover:bg-action-hover"
                      : "border border-strong text-ink-primary hover:bg-interactive"
                  }`}
                >
                  {plan.ctaLabel}
                </Link>
              </div>
            );
          })}
        </section>

        {/* Enterprise Strip */}
        <section className="rounded-[8px] bg-sheet border border-subtle p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[15.5px] font-semibold text-ink-primary">Enterprise Dedicated</h2>
            <p className="text-[13.5px] text-ink-secondary mt-0.5 max-w-[65ch]">
              Dedicated isolated worker pools, SAML/SSO enforcement, BYOK KMS, and custom SLA.
            </p>
          </div>
          <Link
            href="/trust/security"
            className="h-9 min-h-[44px] sm:min-h-[36px] px-4 rounded-[6px] border border-strong text-[13.5px] font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Review Security Architecture
          </Link>
        </section>

        {/* Capability Matrix */}
        <section className="space-y-4">
          <h2 className="text-[18px] font-semibold text-ink-primary">
            Technical Capability &amp; Quota Matrix
          </h2>
          <div className="rounded-[8px] border border-subtle overflow-x-auto bg-rail">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-[12px] font-semibold text-ink-muted">
                  <th className="py-3 px-4">Capability</th>
                  <th className="py-3 px-4">Free / Sandbox</th>
                  <th className="py-3 px-4">Pro Workspace</th>
                  <th className="py-3 px-4">Team &amp; Agency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-[13.5px] tabular-nums">
                {MATRIX_ROWS.map((row) => (
                  <tr key={row.cap} className="hover:bg-interactive/40 transition-colors duration-quick">
                    <td className="py-3 px-4 text-ink-primary font-medium">{row.cap}</td>
                    <td className="py-3 px-4 text-ink-secondary">{row.free}</td>
                    <td className="py-3 px-4 text-ink-primary">{row.pro}</td>
                    <td className="py-3 px-4 text-ink-primary">{row.team}</td>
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
