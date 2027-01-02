"use client";

import React, { useId, useRef } from "react";
import { X } from "lucide-react";
import { useDialogFocus } from "@/components/ui/use-dialog-focus";

export interface SlideOverDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly subtitle?: string;
  readonly footer?: React.ReactNode;
  readonly children: React.ReactNode;
}

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
}: SlideOverDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const subtitleId = useId();

  useDialogFocus(panelRef, { open, onClose });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
    >
      <div
        className="dialog-backdrop-enter fixed inset-0 bg-canvas/80"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="drawer-panel-enter relative z-10 w-full max-w-[540px] glass-instrument border-l border-strong h-[100dvh] flex flex-col focus:outline-none"
      >
        <div className="px-5 py-4 border-b border-subtle flex items-start justify-between gap-3 bg-sheet/80">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[16px] font-semibold text-ink-primary truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p
                id={subtitleId}
                className="text-[12px] font-mono text-ink-muted mt-0.5 truncate"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="h-9 w-9 min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-[36px] rounded-[6px] border border-strong bg-transparent text-ink-secondary hover:text-ink-primary hover:bg-interactive flex items-center justify-center shrink-0 transition-colors duration-quick"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-subtle flex flex-wrap items-center justify-between gap-2.5 bg-rail">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
