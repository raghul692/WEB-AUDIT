"use client";

import React, { useRef } from "react";

export interface TabOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly badge?: number | string;
  readonly disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  readonly options: readonly TabOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly ariaLabel: string;
  readonly idPrefix?: string;
  readonly hasPanels?: boolean;
  readonly variant?: "pill" | "underline";
  readonly className?: string;
}

function findNextEnabledIndex<T extends string>(
  options: readonly TabOption<T>[],
  startIndex: number,
  step: 1 | -1
): number {
  const len = options.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (startIndex + step * offset + len) % len;
    if (!options[idx]?.disabled) return idx;
  }
  return startIndex;
}

export function Tabs<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  idPrefix = "tab",
  hasPanels = false,
  variant = "pill",
  className = "",
}: TabsProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function focusAndSelect(nextIndex: number) {
    const target = options[nextIndex];
    if (!target || target.disabled) return;
    onChange(target.value);
    buttonRefs.current[nextIndex]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusAndSelect(findNextEnabledIndex(options, currentIndex, 1));
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusAndSelect(findNextEnabledIndex(options, currentIndex, -1));
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) focusAndSelect(first);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          focusAndSelect(i);
          break;
        }
      }
    }
  }

  const containerClass =
    variant === "underline"
      ? `flex items-center gap-1 overflow-x-auto border-b border-subtle ${className}`
      : `inline-flex flex-wrap items-center gap-1 p-1 rounded-control bg-code border border-subtle ${className}`;

  return (
    <div role="tablist" aria-label={ariaLabel} className={containerClass}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const tabClass =
          variant === "underline"
            ? selected
              ? "border-b-2 border-action text-ink-primary font-semibold"
              : "border-b-2 border-transparent text-ink-secondary hover:text-ink-primary"
            : selected
            ? "bg-interactive text-ink-primary font-semibold border border-subtle"
            : "border border-transparent text-ink-secondary hover:text-ink-primary hover:bg-elevated";

        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            id={`${idPrefix}-tab-${option.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={hasPanels ? `${idPrefix}-panel-${option.value}` : undefined}
            tabIndex={selected ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] touch-target-mobile px-3 py-1.5 text-xs whitespace-nowrap rounded-tag transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-45 disabled:cursor-not-allowed ${tabClass}`}
          >
            <span>{option.label}</span>
            {option.badge !== undefined && (
              <span className="px-1.5 py-0.5 rounded-tag bg-elevated text-ink-muted text-[11px] tabular-nums">
                {option.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
