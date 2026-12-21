import React from "react";
import {
  Ban,
  CheckCheck,
  CheckCircle,
  CircleDot,
  Clock,
  Eye,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from "lucide-react";

export type WorkflowStatus =
  | "new"
  | "triaged"
  | "accepted"
  | "in_progress"
  | "fixed_pending_verification"
  | "resolved"
  | "accepted_risk"
  | "false_positive"
  | "reopened";

const WORKFLOW_CONFIG: Record<
  WorkflowStatus,
  {
    color: string;
    bg: string;
    border: string;
    label: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  new: {
    color: "text-status-low-fg",
    bg: "bg-status-low-bg",
    border: "border-status-low-border",
    label: "New",
    Icon: CircleDot,
  },
  triaged: {
    color: "text-accent",
    bg: "bg-accent-soft",
    border: "border-accent-border",
    label: "Triaged",
    Icon: Eye,
  },
  accepted: {
    color: "text-status-low-fg",
    bg: "bg-status-low-bg",
    border: "border-status-low-border",
    label: "Accepted",
    Icon: CheckCircle,
  },
  accepted_risk: {
    color: "text-status-medium-fg",
    bg: "bg-status-medium-bg",
    border: "border-status-medium-border",
    label: "Risk accepted",
    Icon: ShieldCheck,
  },
  in_progress: {
    color: "text-ink-secondary",
    bg: "bg-elevated",
    border: "border-strong",
    label: "In progress",
    Icon: Wrench,
  },
  fixed_pending_verification: {
    color: "text-status-high-fg",
    bg: "bg-status-high-bg",
    border: "border-status-high-border",
    label: "Fixed pending retest",
    Icon: Clock,
  },
  resolved: {
    color: "text-status-verified-fg",
    bg: "bg-status-verified-bg",
    border: "border-status-verified-border",
    label: "Resolved",
    Icon: CheckCheck,
  },
  reopened: {
    color: "text-status-critical-fg",
    bg: "bg-status-critical-bg",
    border: "border-status-critical-border",
    label: "Reopened",
    Icon: RotateCcw,
  },
  false_positive: {
    color: "text-ink-muted",
    bg: "bg-status-untested-bg",
    border: "border-subtle",
    label: "False positive",
    Icon: Ban,
  },
};

export interface WorkflowBadgeProps {
  readonly status: string;
}

export function WorkflowBadge({ status }: WorkflowBadgeProps) {
  const key = (status in WORKFLOW_CONFIG ? status : "new") as WorkflowStatus;
  const config = WORKFLOW_CONFIG[key];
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
