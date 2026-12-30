import React from "react";

export type MetricTone = "neutral" | "accent" | "verified" | "warning" | "critical";

export interface MetricTileItem {
  readonly label: string;
  readonly value: string | number;
  readonly hint?: string;
  readonly badge?: string;
  readonly tone?: MetricTone;
  readonly progressPct?: number | null;
}

export interface MetricStripProps {
  readonly items: readonly MetricTileItem[];
  readonly ariaLabel: string;
  readonly columns?: 3 | 4;
}

const VALUE_TONE_CLASS: Readonly<Record<MetricTone, string>> = {
  neutral: "text-ink-primary",
  accent: "text-accent",
  verified: "text-status-verified-fg",
  warning: "text-status-high-fg",
  critical: "text-status-critical-fg",
};

const BAR_TONE_CLASS: Readonly<Record<MetricTone, string>> = {
  neutral: "bg-ink-secondary",
  accent: "bg-action",
  verified: "bg-status-verified-fg",
  warning: "bg-status-high-fg",
  critical: "bg-status-critical-fg",
};

export function MetricStrip({ items, ariaLabel, columns = 4 }: MetricStripProps) {
  const gridCols =
    columns === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

  return (
    <section aria-label={ariaLabel} className={`grid ${gridCols} gap-3`}>
      {items.map((item) => {
        const tone = item.tone ?? "neutral";
        const pct =
          typeof item.progressPct === "number"
            ? Math.max(0, Math.min(100, item.progressPct))
            : null;

        return (
          <article
            key={item.label}
            className="rounded-inner bg-sheet border border-subtle p-4 flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">{item.label}</span>
              {item.badge && (
                <span className="px-1.5 py-0.5 rounded-tag bg-code border border-subtle font-mono text-[11px] text-ink-secondary">
                  {item.badge}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <div
                className={`text-2xl font-semibold tabular-nums tracking-tight ${VALUE_TONE_CLASS[tone]}`}
              >
                {item.value}
              </div>

              {pct !== null && (
                <div
                  className="h-1.5 w-full rounded-full bg-code border border-subtle overflow-hidden"
                  role="progressbar"
                  aria-label={item.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pct)}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-standard ease-standard ${BAR_TONE_CLASS[tone]}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>

            {item.hint && <p className="text-xs text-ink-secondary">{item.hint}</p>}
          </article>
        );
      })}
    </section>
  );
}
