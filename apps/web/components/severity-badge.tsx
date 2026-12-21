import React from "react";

export type Severity = "critical" | "high" | "medium" | "low" | "informational";

const SEVERITY_CONFIG: Record<
  Severity,
  { color: string; bg: string; border: string; label: string }
> = {
  critical: {
    color: "text-status-critical-fg",
    bg: "bg-status-critical-bg",
    border: "border-status-critical-border",
    label: "Critical",
  },
  high: {
    color: "text-status-high-fg",
    bg: "bg-status-high-bg",
    border: "border-status-high-border",
    label: "High",
  },
  medium: {
    color: "text-status-medium-fg",
    bg: "bg-status-medium-bg",
    border: "border-status-medium-border",
    label: "Medium",
  },
  low: {
    color: "text-status-low-fg",
    bg: "bg-status-low-bg",
    border: "border-status-low-border",
    label: "Low",
  },
  informational: {
    color: "text-ink-secondary",
    bg: "bg-elevated",
    border: "border-subtle",
    label: "Info",
  },
};

export interface SeverityGlyphProps {
  readonly severity: string;
}

export function SeverityGlyph({ severity }: SeverityGlyphProps) {
  if (severity === "critical") {
    return (
      <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
        <path d="M4 0.5L7.5 4L4 7.5L0.5 4Z" fill="currentColor" />
      </svg>
    );
  }
  if (severity === "high") {
    return (
      <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
        <path d="M4 0.8L7.4 7H0.6Z" fill="currentColor" />
      </svg>
    );
  }
  if (severity === "medium") {
    return (
      <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="6" height="6" rx="1" fill="currentColor" />
      </svg>
    );
  }
  if (severity === "low") {
    return (
      <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
        <circle cx="4" cy="4" r="3" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
      <circle cx="4" cy="4" r="2.75" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

export interface SeverityBadgeProps {
  readonly severity: string;
}

export function SeverityBadge({ severity }: SeverityBadgeProps) {
  const key = (severity in SEVERITY_CONFIG ? severity : "informational") as Severity;
  const config = SEVERITY_CONFIG[key];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[12px] font-medium border whitespace-nowrap ${config.bg} ${config.color} ${config.border}`}
    >
      <SeverityGlyph severity={key} />
      {config.label}
    </span>
  );
}
