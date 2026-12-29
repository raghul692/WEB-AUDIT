"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Tabs, type TabOption } from "@/components/ui/tabs";
import { ENGINE_CATALOG_ITEMS, type EngineCategory } from "./landing-data";

const CATEGORY_TABS: readonly TabOption<EngineCategory>[] = [
  { value: "all", label: "All modules", badge: ENGINE_CATALOG_ITEMS.length },
  { value: "security", label: "Security & Infra", badge: 4 },
  { value: "performance", label: "Perf, A11y & SEO", badge: 4 },
  { value: "ux", label: "Browser & UX", badge: 4 },
  { value: "deep", label: "Deep / Disabled", badge: 4 },
] as const;

/** Filterable catalog explorer mapped straight from workers/engines/catalog.py and adapters. */
export function EngineCatalogGrid() {
  const [category, setCategory] = useState<EngineCategory>("all");

  const visibleItems =
    category === "all"
      ? ENGINE_CATALOG_ITEMS
      : ENGINE_CATALOG_ITEMS.filter((item) => item.category === category);

  return (
    <section aria-labelledby="engines-heading" className="py-16 lg:py-24 border-t border-subtle space-y-7">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2 max-w-[64ch]">
          <div className="section-label">Engine catalog</div>
          <h2
            id="engines-heading"
            className="font-display text-[26px] sm:text-[34px] font-semibold text-ink-primary leading-[1.12] tracking-[-0.03em]"
          >
            16 catalog entries, transparently scoped.
          </h2>
          <p className="text-[15px] text-ink-secondary leading-[1.6]">
            13 public-ready catalog entries plus HTTP header and crawler adapters execute in standard mode. Deep Audit modules, active Nuclei scanning, and LLM remediation stay off by default.
          </p>
        </div>

        <Link
          href="/demo"
          className="inline-flex items-center min-h-[36px] text-[13.5px] font-medium text-accent hover:underline underline-offset-4 shrink-0"
        >
          Inspect engine states in live demo
        </Link>
      </div>

      <Tabs
        options={CATEGORY_TABS}
        value={category}
        onChange={setCategory}
        ariaLabel="Filter engine catalog by category"
        idPrefix="engine-explorer"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visibleItems.map((item) => (
          <div
            key={`${item.catalogId}-${item.adapter}`}
            className="rounded-inner border border-subtle bg-rail px-4 py-3.5 flex items-start justify-between gap-4"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-accent">{item.catalogId}</span>
                <span className="font-mono text-[11px] text-ink-muted">· {item.adapter}</span>
              </div>
              <h3 className="text-[14.5px] font-semibold text-ink-primary">{item.name}</h3>
              <p className="text-[13px] text-ink-secondary leading-[1.55]">{item.summary}</p>
            </div>

            {item.activeInPublic ? (
              <span className="px-2 py-0.5 rounded-tag bg-status-verified-bg border border-status-verified-border text-[11px] font-medium text-status-verified-fg whitespace-nowrap shrink-0">
                Public Active
              </span>
            ) : (
              <span className="untested-chip shrink-0">Disabled by default</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
