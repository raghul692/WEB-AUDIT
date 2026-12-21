import React from "react";
import {
  CheckCircle2,
  CircleDashed,
  CircleHelp,
  CircleSlash,
  Minus,
  Radio,
} from "lucide-react";

export type Verification =
  | "confirmed"
  | "likely"
  | "potential"
  | "not_reproducible"
  | "not_tested"
  | "not_applicable";

const VERIFICATION_CONFIG: Record<
  Verification,
  {
    color: string;
    bg: string;
    border: string;
    label: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  confirmed: {
    color: "text-status-verified-fg",
    bg: "bg-status-verified-bg",
    border: "border-status-verified-border",
    label: "Confirmed",
    Icon: CheckCircle2,
  },
  likely: {
    color: "text-status-low-fg",
    bg: "bg-status-low-bg",
    border: "border-status-low-border",
    label: "Likely",
    Icon: Radio,
  },
  potential: {
    color: "text-status-medium-fg",
    bg: "bg-status-medium-bg",
    border: "border-status-medium-border",
    label: "Potential",
    Icon: CircleHelp,
  },
  not_reproducible: {
    color: "text-status-untested-fg",
    bg: "bg-elevated",
    border: "border-strong",
    label: "Not reproducible",
    Icon: CircleSlash,
  },
  not_tested: {
    color: "text-status-untested-fg",
    bg: "bg-status-untested-bg",
    border: "border-dashed border-status-untested-border",
    label: "Not tested",
    Icon: CircleDashed,
  },
  not_applicable: {
    color: "text-ink-muted",
    bg: "bg-status-untested-bg",
    border: "border-dashed border-subtle",
    label: "N/A",
    Icon: Minus,
  },
};

export interface VerificationBadgeProps {
  readonly verification: string;
}

export function VerificationBadge({ verification }: VerificationBadgeProps) {
  const key = (verification in VERIFICATION_CONFIG ? verification : "not_tested") as Verification;
  const config = VERIFICATION_CONFIG[key];
  const { Icon } = config;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[12px] font-medium border whitespace-nowrap ${config.bg} ${config.color} ${config.border}`}
    >
      <Icon className="w-3 h-3 shrink-0" strokeWidth={1.85} aria-hidden="true" />
      {config.label}
    </span>
  );
}
