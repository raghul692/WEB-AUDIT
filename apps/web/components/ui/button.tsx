"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant =
  | "default"
  | "destructive"
  | "success"
  | "outline"
  | "secondary"
  | "ghost"
  | "link";
type Size = "default" | "sm" | "lg" | "icon";

const VARIANT_CLASSES: Record<Variant, string> = {
  default:
    "bg-action text-action-ink font-semibold enabled:hover:bg-action-hover enabled:active:brightness-95 border border-transparent",
  destructive:
    "bg-status-critical-bg text-status-critical-fg border border-status-critical-border enabled:hover:bg-status-critical-border/40 enabled:active:brightness-95",
  success:
    "bg-status-verified-bg text-status-verified-fg border border-status-verified-border enabled:hover:bg-status-verified-border/40 enabled:active:brightness-95",
  outline:
    "border border-strong bg-transparent text-ink-primary enabled:hover:bg-interactive enabled:active:bg-elevated",
  secondary:
    "bg-elevated border border-subtle text-ink-primary enabled:hover:bg-interactive enabled:hover:border-strong enabled:active:bg-sheet",
  ghost:
    "text-ink-secondary border border-transparent enabled:hover:bg-interactive enabled:hover:text-ink-primary enabled:active:bg-elevated",
  link: "text-accent border border-transparent underline-offset-4 hover:underline",
};

const SIZE_CLASSES: Record<Size, string> = {
  default: "h-9 min-h-[44px] sm:min-h-[36px] min-w-[24px] px-3.5 text-[13.5px] rounded-[6px]",
  sm: "h-8 min-h-[44px] sm:min-h-[32px] min-w-[24px] px-3 text-[12.5px] rounded-[6px]",
  lg: "h-10 min-h-[44px] min-w-[24px] px-4.5 text-[14px] rounded-[6px]",
  icon: "h-9 w-9 min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-[36px] rounded-[6px]",
};

export interface ButtonProps extends Readonly<React.ButtonHTMLAttributes<HTMLButtonElement>> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "default",
      size = "default",
      loading = false,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        disabled={isDisabled}
        aria-disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          "relative overflow-hidden inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap transition-colors duration-quick ease-standard focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 disabled:cursor-not-allowed",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        <span className={cn("inline-flex items-center justify-center gap-2", loading && "opacity-0")}>
          {children}
        </span>
        {loading && (
          <span className="pointer-events-none absolute inset-0 inline-flex items-center justify-center">
            <Loader2
              data-testid="button-spinner"
              className="h-[14px] w-[14px] animate-spin shrink-0"
              aria-hidden="true"
            />
          </span>
        )}
      </button>
    );
  }
);
Button.displayName = "Button";
