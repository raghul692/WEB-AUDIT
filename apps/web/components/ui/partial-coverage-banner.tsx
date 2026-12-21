import React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

export interface PartialCoverageBannerProps {
  readonly title?: string;
  readonly message: string;
  readonly notTestedCount?: number;
  readonly actionHref?: string;
  readonly actionLabel?: string;
}

export function PartialCoverageBanner({
  title = "Partial Execution Coverage",
  message,
  notTestedCount,
  actionHref,
  actionLabel = "Review requirements",
}: PartialCoverageBannerProps) {
  return (
    <div
      role="status"
      className="rounded-[6px] bg-elevated border border-subtle border-l-2 border-l-status-medium-fg px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle
          className="w-4 h-4 text-status-medium-fg shrink-0 mt-0.5"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13.5px] font-semibold text-ink-primary">{title}</span>
            {typeof notTestedCount === "number" && notTestedCount > 0 && (
              <span className="untested-chip">{notTestedCount} Not tested</span>
            )}
          </div>
          <p className="text-[13px] text-ink-secondary mt-0.5">{message}</p>
        </div>
      </div>
      {actionHref && (
        <Link
          href={actionHref}
          className="inline-flex items-center min-h-[28px] text-[13px] font-medium text-accent hover:underline whitespace-nowrap"
        >
          {actionLabel} →
        </Link>
      )}
    </div>
  );
}
