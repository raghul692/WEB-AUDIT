"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { BILLING_TIERS } from "@/data/demo-fixtures";
import { validateIndianGstin } from "@/lib/validators";

const CURRENT_PLAN = { id: "pro" as const, annual: false };

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export default function BillingQuotaCheckoutPage() {
  const [annual, setAnnual] = useState(false);
  const [selectedTier, setSelectedTier] = useState<"free" | "pro" | "team">("team");
  const [entityName, setEntityName] = useState("");
  const [gstin, setGstin] = useState("");
  const [gstinError, setGstinError] = useState("");
  const [receiptEmail, setReceiptEmail] = useState("");
  const [notice, setNotice] = useState("");

  const activeTier = BILLING_TIERS.find((t) => t.id === selectedTier) || BILLING_TIERS[2];
  const basePrice = annual ? Math.round(activeTier.monthly * 0.85) : activeTier.monthly;
  const gstAmount = Math.round(basePrice * 0.18);
  const totalInr = basePrice + gstAmount;
  const isCurrentSelection = selectedTier === CURRENT_PLAN.id && annual === CURRENT_PLAN.annual;

  function handlePreviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    setGstinError("");
    if (isCurrentSelection) return;

    if (gstin.trim() !== "" && !validateIndianGstin(gstin)) {
      setGstinError("Enter a valid 15-character Indian GSTIN (e.g. 29ABCDE1234F1Z5).");
      return;
    }

    setNotice(
      `Quota upgrade quote prepared for ${activeTier.name} (${formatInr(totalInr)}/mo incl. 18% GST). Live payment processor integration is not yet connected.`
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Upgrade Workspace Quota &amp; Tier
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Provision additional worker concurrency, monthly scan capacity, and retention controls.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Tabs
            ariaLabel="Billing cycle"
            idPrefix="billing-cycle"
            options={[
              { value: "monthly" as const, label: "Monthly" },
              { value: "annual" as const, label: "Annual (-15%)" },
            ]}
            value={annual ? "annual" : "monthly"}
            onChange={(val) => setAnnual(val === "annual")}
          />
          <Link
            href="/pricing"
            className="min-h-11 sm:min-h-8 inline-flex items-center text-sm text-accent hover:underline"
          >
            Compare Tiers
          </Link>
        </div>
      </section>

      <div className="rounded-md bg-sheet border border-subtle border-l-2 border-l-status-medium-fg px-4 py-2.5 text-sm text-ink-secondary">
        Live payment checkout is not yet enabled. This workspace previews tier capacity and GST invoice breakdowns without charging any card.
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <section className="space-y-2.5">
            <h2 className="text-base font-medium text-ink-primary">Select Capacity Tier</h2>
            {BILLING_TIERS.map((tier) => {
              const selected = selectedTier === tier.id;
              const price = annual ? Math.round(tier.monthly * 0.85) : tier.monthly;
              const gst = Math.round(price * 0.18);
              const inclGst = price + gst;
              return (
                <button
                  key={tier.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedTier(tier.id)}
                  className={`w-full min-h-11 text-left p-4 rounded-lg border transition-colors duration-quick flex items-center justify-between gap-4 ${
                    selected
                      ? "bg-elevated border-focus"
                      : "bg-sheet border-subtle hover:border-strong"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink-primary flex flex-wrap items-center gap-2">
                      <span>{tier.name}</span>
                      {tier.id === CURRENT_PLAN.id && (
                        <span className="px-2 py-0.5 rounded bg-accent-soft border border-accent-border text-xs font-medium text-accent">
                          Current Plan (Preview)
                        </span>
                      )}
                      {selected && <Check className="w-4 h-4 text-accent" aria-hidden="true" />}
                    </div>
                    <div className="text-xs text-ink-secondary mt-1">{tier.meta}</div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-sm font-semibold text-ink-primary">
                      {formatInr(price)} / mo <span className="text-xs font-normal text-ink-muted">+ 18% GST</span>
                    </div>
                    {price > 0 && (
                      <div className="text-xs text-ink-muted">
                        {formatInr(inclGst)} incl. GST
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </section>

          <form
            id="billing-preview-form"
            onSubmit={handlePreviewSubmit}
            className="rounded-lg bg-sheet border border-subtle p-5 space-y-4"
          >
            <h2 className="text-base font-medium text-ink-primary">Billing Entity &amp; GST Invoice Details</h2>
            <Input
              label="Legal entity name"
              placeholder="Your legal entity name"
              value={entityName}
              onChange={(e) => setEntityName(e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Input
                label="GSTIN (Optional)"
                placeholder="29ABCDE1234F1Z5"
                value={gstin}
                onChange={(e) => {
                  setGstin(e.target.value.toUpperCase());
                  if (gstinError) setGstinError("");
                }}
                error={gstinError}
                className="font-mono uppercase"
              />
              <Input
                label="Billing receipt email"
                type="email"
                placeholder="billing@yourcompany.com"
                value={receiptEmail}
                onChange={(e) => setReceiptEmail(e.target.value)}
              />
            </div>
          </form>
        </div>

        <aside className="lg:col-span-5 rounded-lg bg-elevated border border-strong p-5 space-y-4">
          <h2 className="text-base font-medium text-ink-primary">
            {activeTier.name} · {annual ? "Annual" : "Monthly"}
          </h2>
          <div className="divide-y divide-subtle text-sm">
            <div className="py-2.5 flex justify-between gap-2">
              <span className="text-ink-secondary">Subtotal</span>
              <span className="text-ink-primary tabular-nums">{formatInr(basePrice)}</span>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <span className="text-ink-secondary">GST (18%)</span>
              <span className="text-ink-secondary tabular-nums">{formatInr(gstAmount)}</span>
            </div>
            <div className="py-3 flex justify-between items-baseline gap-2 font-semibold">
              <span className="text-ink-primary">Total payable / mo</span>
              <span className="text-lg text-ink-primary tabular-nums">
                {formatInr(totalInr)} / mo
              </span>
            </div>
          </div>
          <Button type="submit" form="billing-preview-form" disabled={isCurrentSelection} className="w-full">
            {isCurrentSelection ? "Active Plan (Select another tier or cycle)" : "Prepare Upgrade Quote"}
          </Button>
        </aside>
      </div>
    </div>
  );
}
