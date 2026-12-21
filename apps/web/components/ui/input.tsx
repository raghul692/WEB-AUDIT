"use client";

import React from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface InputProps extends Readonly<React.InputHTMLAttributes<HTMLInputElement>> {
  label?: string;
  error?: string;
  hint?: string;
  leftAdornment?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, leftAdornment, id, disabled, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    const describedBy = errorId || hintId || props["aria-describedby"];

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="block text-[13px] font-medium text-ink-secondary">
            {label}
          </label>
        )}
        <div
          className={cn(
            "flex items-center rounded-[6px] border bg-code transition-colors duration-quick ease-standard",
            error
              ? "border-status-critical-fg focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-status-critical-fg"
              : "border-strong hover:border-ink-muted focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus",
            disabled && "opacity-55 cursor-not-allowed bg-rail"
          )}
        >
          {leftAdornment && (
            <div className="pl-3 text-ink-muted flex items-center shrink-0">{leftAdornment}</div>
          )}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              "w-full h-9 min-h-[44px] sm:min-h-[36px] bg-transparent px-3 text-[13.5px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none disabled:cursor-not-allowed",
              className
            )}
            {...props}
          />
        </div>
        {error ? (
          <p
            id={errorId}
            className="text-[12px] text-status-critical-fg flex items-start gap-1.5"
            role="alert"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </p>
        ) : hint ? (
          <p id={hintId} className="text-[12px] text-ink-muted">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = "Input";
