"use client";

import React, { useRef } from "react";

export interface RadioOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

export interface RadioGroupProps<T extends string = string> {
  readonly options: readonly RadioOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly ariaLabel: string;
  readonly layout?: "row" | "grid";
  readonly className?: string;
}

function nextEnabled<T extends string>(
  options: readonly RadioOption<T>[],
  index: number,
  step: 1 | -1
): number {
  const len = options.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (index + step * offset + len) % len;
    if (!options[idx]?.disabled) return idx;
  }
  return index;
}

export function RadioGroup<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  layout = "row",
  className = "",
}: RadioGroupProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function selectAt(index: number) {
    const opt = options[index];
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    refs.current[index]?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      selectAt(nextEnabled(options, index, 1));
      return;
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      selectAt(nextEnabled(options, index, -1));
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) selectAt(first);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          selectAt(i);
          break;
        }
      }
    }
  }

  const containerClass =
    layout === "grid"
      ? `grid gap-2.5 sm:grid-cols-2 ${className}`
      : `flex flex-wrap gap-2 ${className}`;

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={containerClass}>
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`text-left min-h-[40px] touch-target-mobile px-3.5 py-2.5 rounded-control border transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-45 disabled:cursor-not-allowed ${
              checked
                ? "bg-accent-soft border-accent-border text-ink-primary"
                : "bg-elevated border-subtle text-ink-secondary hover:text-ink-primary hover:border-strong"
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`w-3.5 h-3.5 rounded-full border shrink-0 inline-flex items-center justify-center ${
                  checked ? "border-action bg-action" : "border-strong bg-code"
                }`}
                aria-hidden="true"
              >
                {checked && <span className="w-1.5 h-1.5 rounded-full bg-action-ink" />}
              </span>
              <span className="text-xs font-semibold">{option.label}</span>
            </div>
            {option.description && (
              <p className="text-xs text-ink-muted mt-1 pl-5 leading-snug">{option.description}</p>
            )}
          </button>
        );
      })}
    </div>
  );
}
