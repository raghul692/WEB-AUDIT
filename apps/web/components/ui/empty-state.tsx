"use client";

import React from "react";
import { LucideIcon } from "lucide-react";

export interface EmptyStateProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
  readonly action?: React.ReactNode;
  readonly secondaryAction?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="rounded-[8px] bg-sheet border border-subtle px-6 py-10 text-center flex flex-col items-center justify-center">
      <div className="w-10 h-10 rounded-[8px] bg-elevated border border-subtle flex items-center justify-center text-ink-muted mb-3">
        <Icon className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
      </div>
      <h3 className="text-[15.5px] font-semibold text-ink-primary tracking-[-0.01em]">{title}</h3>
      <p className="text-[13.5px] text-ink-secondary max-w-md mt-1.5 leading-relaxed">{description}</p>
      {(action || secondaryAction) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
