import React from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "teal" | "cobalt" | "sky" | "amber" | "red" | "verified" | "untested";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-elevated text-ink-secondary border-subtle",
  teal: "bg-status-verified-bg text-status-verified-fg border-status-verified-border",
  verified: "bg-status-verified-bg text-status-verified-fg border-status-verified-border",
  cobalt: "bg-accent-soft text-accent border-accent-border",
  sky: "bg-status-low-bg text-status-low-fg border-status-low-border",
  amber: "bg-status-medium-bg text-status-medium-fg border-status-medium-border",
  red: "bg-status-critical-bg text-status-critical-fg border-status-critical-border",
  untested: "bg-status-untested-bg text-status-untested-fg border-dashed border-status-untested-border",
};

export interface BadgeProps extends Readonly<React.HTMLAttributes<HTMLSpanElement>> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutral", className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[12px] font-medium whitespace-nowrap",
        TONE_CLASSES[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
