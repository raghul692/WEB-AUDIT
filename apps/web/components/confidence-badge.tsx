import React from "react";

export type Confidence = "low" | "medium" | "high";

const CONFIDENCE_CONFIG: Record<
  Confidence,
  { color: string; bg: string; border: string; label: string; bars: number }
> = {
  low: {
    color: "text-status-medium-fg",
    bg: "bg-status-medium-bg",
    border: "border-status-medium-border",
    label: "Low Confidence",
    bars: 1,
  },
  medium: {
    color: "text-status-low-fg",
    bg: "bg-status-low-bg",
    border: "border-status-low-border",
    label: "Medium Confidence",
    bars: 2,
  },
  high: {
    color: "text-status-verified-fg",
    bg: "bg-status-verified-bg",
    border: "border-status-verified-border",
    label: "High Confidence",
    bars: 3,
  },
};

export interface ConfidenceBadgeProps {
  readonly confidence: string;
}

export function ConfidenceBadge({ confidence }: ConfidenceBadgeProps) {
  const key = (confidence in CONFIDENCE_CONFIG ? confidence : "medium") as Confidence;
  const config = CONFIDENCE_CONFIG[key];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[12px] font-medium border whitespace-nowrap ${config.bg} ${config.color} ${config.border}`}
    >
      <span className="inline-flex items-end gap-[1.5px] h-2.5" aria-hidden="true">
        {[1, 2, 3].map((level) => (
          <span
            key={level}
            className={`w-[2.5px] rounded-[1px] ${
              level <= config.bars ? "bg-current" : "bg-current opacity-25"
            }`}
            style={{ height: `${level * 3 + 1}px` }}
          />
        ))}
      </span>
      {config.label}
    </span>
  );
}
