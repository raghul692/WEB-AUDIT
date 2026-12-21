import React from "react";
import { Database, GitCommit, Globe, ShieldAlert } from "lucide-react";
import { EVIDENCE_SOURCE_META, type EvidenceSourceKind } from "@/lib/engines";

const SOURCE_STYLE: Readonly<
  Record<
    EvidenceSourceKind,
    {
      cls: string;
      Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    }
  >
> = {
  public_observation: {
    cls: "text-status-low-fg bg-status-low-bg border-status-low-border",
    Icon: Globe,
  },
  source_review: {
    cls: "text-accent bg-accent-soft border-accent-border",
    Icon: GitCommit,
  },
  runtime_authenticated: {
    cls: "text-status-high-fg bg-status-high-bg border-status-high-border",
    Icon: ShieldAlert,
  },
  db_metadata: {
    cls: "text-status-verified-fg bg-status-verified-bg border-status-verified-border",
    Icon: Database,
  },
};

export function inferEvidenceSource(input: {
  source?: string | null;
  engine?: string | null;
  category?: string | null;
}): EvidenceSourceKind {
  const s = (input.source || "").toLowerCase();
  if (s === "source_review" || s.includes("git")) return "source_review";
  if (s === "db_metadata" || s.includes("database")) return "db_metadata";
  if (s === "runtime_authenticated" || s.includes("auth")) return "runtime_authenticated";
  const eng = (input.engine || "").toLowerCase();
  if (eng.includes("db_") || eng.includes("rls")) return "db_metadata";
  if (eng.includes("source")) return "source_review";
  return "public_observation";
}

export interface EvidenceSourceBadgeProps {
  readonly source: EvidenceSourceKind;
  readonly compact?: boolean;
}

export function EvidenceSourceBadge({ source, compact = false }: EvidenceSourceBadgeProps) {
  const meta = EVIDENCE_SOURCE_META[source];
  const { cls, Icon } = SOURCE_STYLE[source];
  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-tag border text-xs font-medium whitespace-nowrap ${cls}`}
    >
      <Icon className="w-3 h-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
