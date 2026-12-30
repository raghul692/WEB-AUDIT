"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface PageHeaderProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly badge?: string;
  readonly backHref?: string;
  readonly backLabel?: string;
  readonly syncedAt?: string | null;
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
  readonly actions?: React.ReactNode;
}

function formatSyncTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Updated";
  return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function PageHeader({
  title,
  subtitle,
  badge,
  backHref,
  backLabel = "Back",
  syncedAt,
  refreshing = false,
  onRefresh,
  actions,
}: PageHeaderProps) {
  return (
    <section className="space-y-3">
      {backHref && (
        <div>
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 min-h-[28px] text-xs font-medium text-ink-muted hover:text-ink-primary transition-colors duration-quick"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] leading-[1.18] font-semibold text-ink-primary tracking-[-0.025em]">
              {title}
            </h1>
            {badge && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] font-medium text-ink-secondary">
                {badge}
              </span>
            )}
            {syncedAt && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-tag bg-sheet border border-subtle text-[11px] text-ink-muted tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-status-verified-fg" aria-hidden="true" />
                <time dateTime={syncedAt}>Synced {formatSyncTime(syncedAt)}</time>
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-[13.5px] text-ink-secondary max-w-[66ch] leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>

        {(onRefresh || actions) && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {onRefresh && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRefresh}
                loading={refreshing}
                aria-label="Refresh telemetry"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Refresh</span>
              </Button>
            )}
            {actions}
          </div>
        )}
      </div>
    </section>
  );
}
