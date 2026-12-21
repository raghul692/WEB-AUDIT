"use client";

import React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StepItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
}

export interface StepperProps {
  readonly steps: readonly StepItem[];
  readonly currentIndex: number;
  readonly onStepClick?: (index: number) => void;
}

export function Stepper({ steps, currentIndex, onStepClick }: StepperProps) {
  return (
    <ol
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
      aria-label="Progress steps"
    >
      {steps.map((step, idx) => {
        const done = idx < currentIndex;
        const active = idx === currentIndex;
        const stateClass = active
          ? "bg-interactive border-focus"
          : done
          ? "bg-sheet border-strong hover:bg-elevated"
          : "bg-rail border-subtle opacity-85";

        const badgeClass = done
          ? "bg-status-verified-bg text-status-verified-fg border border-status-verified-border"
          : active
          ? "bg-action text-action-ink font-semibold"
          : "bg-code text-ink-muted border border-subtle";

        return (
          <li key={step.id}>
            <button
              type="button"
              disabled={!onStepClick}
              aria-current={active ? "step" : undefined}
              onClick={() => onStepClick?.(idx)}
              className={cn(
                "w-full min-h-[44px] text-left rounded-[8px] border p-3 transition-colors duration-quick ease-standard flex items-start gap-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                stateClass,
                onStepClick ? "cursor-pointer" : "cursor-default"
              )}
            >
              <span
                className={cn(
                  "w-5 h-5 rounded-[5px] text-[11px] tabular-nums font-medium flex items-center justify-center shrink-0 mt-0.5",
                  badgeClass
                )}
              >
                {done ? <Check className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" /> : idx + 1}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ink-primary">{step.label}</div>
                {step.description && (
                  <div className="text-[12px] text-ink-secondary mt-0.5">{step.description}</div>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
