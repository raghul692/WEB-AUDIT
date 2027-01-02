"use client";

import React, { useId, useRef } from "react";
import { X } from "lucide-react";
import { useDialogFocus } from "@/components/ui/use-dialog-focus";

export interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string;
  readonly maxWidthClass?: string;
  readonly footer?: React.ReactNode;
  readonly disableEscape?: boolean;
  readonly disableBackdropClose?: boolean;
  readonly hideCloseButton?: boolean;
  readonly children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  maxWidthClass = "max-w-[480px]",
  footer,
  disableEscape = false,
  disableBackdropClose = false,
  hideCloseButton = false,
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useDialogFocus(panelRef, { open, onClose, disableEscape });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
    >
      <div
        className="dialog-backdrop-enter fixed inset-0 bg-canvas/85"
        onClick={() => {
          if (!disableBackdropClose) onClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`dialog-panel-enter relative z-10 w-full ${maxWidthClass} rounded-[10px] glass-instrument border border-strong overflow-hidden focus:outline-none`}
      >
        <div className="px-5 py-4 border-b border-subtle flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[16px] font-semibold text-ink-primary tracking-[-0.015em]"
            >
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="text-[13px] text-ink-secondary mt-1 leading-relaxed"
              >
                {description}
              </p>
            )}
          </div>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="h-9 w-9 min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-[36px] rounded-[6px] border border-strong bg-transparent text-ink-secondary hover:text-ink-primary hover:bg-interactive flex items-center justify-center shrink-0 transition-colors duration-quick"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-subtle bg-rail flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
