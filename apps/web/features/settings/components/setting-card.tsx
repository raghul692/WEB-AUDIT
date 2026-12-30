"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface SettingCardProps {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly headerAction?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly tone?: "default" | "danger";
  readonly highlighted?: boolean;
  readonly children: React.ReactNode;
  readonly className?: string;
}

export function SettingCard({
  id,
  title,
  description,
  headerAction,
  footer,
  tone = "default",
  highlighted = false,
  children,
  className,
}: SettingCardProps) {
  const isDanger = tone === "danger";

  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className={cn(
        "rounded-[8px] border transition-colors duration-quick ease-standard focus:outline-none",
        isDanger
          ? "bg-status-critical-bg/25 border-status-critical-border"
          : "bg-sheet border-subtle",
        highlighted && !isDanger && "border-focus ring-1 ring-focus/40",
        className
      )}
    >
      <header
        className={cn(
          "px-5 py-4 border-b flex flex-wrap items-start justify-between gap-3",
          isDanger ? "border-status-critical-border/60" : "border-subtle"
        )}
      >
        <div className="min-w-0 space-y-0.5">
          <h2
            className={cn(
              "text-[15px] font-semibold tracking-[-0.015em]",
              isDanger ? "text-status-critical-fg" : "text-ink-primary"
            )}
          >
            {title}
          </h2>
          {description && (
            <p className="text-[13px] text-ink-muted leading-relaxed">{description}</p>
          )}
        </div>
        {headerAction && <div className="shrink-0 flex items-center gap-2">{headerAction}</div>}
      </header>

      <div className="p-5 space-y-4">{children}</div>

      {footer && (
        <footer
          className={cn(
            "px-5 py-3 border-t rounded-b-[8px] flex flex-wrap items-center justify-between gap-3",
            isDanger
              ? "border-status-critical-border/60 bg-status-critical-bg/35"
              : "border-subtle bg-rail"
          )}
        >
          {footer}
        </footer>
      )}
    </section>
  );
}
