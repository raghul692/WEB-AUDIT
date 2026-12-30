"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";

export interface ToggleRowProps {
  readonly label: string;
  readonly description?: string;
  readonly checked: boolean;
  readonly onCheckedChange: (next: boolean) => void;
  readonly disabled?: boolean;
  readonly pending?: boolean;
  readonly badge?: React.ReactNode;
  readonly className?: string;
}

export function ToggleRow({
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  pending = false,
  badge,
  className,
}: ToggleRowProps) {
  const labelId = useId();
  const descId = useId();
  const isDisabled = disabled || pending;

  function handleToggle() {
    if (isDisabled) return;
    onCheckedChange(!checked);
  }

  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            id={labelId}
            className={cn(
              "text-[13.5px] font-medium",
              isDisabled ? "text-ink-muted" : "text-ink-primary"
            )}
          >
            {label}
          </span>
          {badge}
        </div>
        {description && (
          <p id={descId} className="text-[12.5px] text-ink-muted leading-relaxed">
            {description}
          </p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        aria-busy={pending || undefined}
        disabled={isDisabled}
        onClick={handleToggle}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-quick ease-standard",
          "min-h-[24px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
          "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer mt-0.5",
          checked
            ? "bg-action border-action"
            : "bg-code border-strong hover:border-ink-muted"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none inline-block h-4 w-4 rounded-full transition-transform duration-quick ease-standard",
            checked
              ? "translate-x-[22px] bg-action-ink"
              : "translate-x-[3px] bg-ink-secondary"
          )}
        />
      </button>
    </div>
  );
}
