"use client";

import React from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface StickySaveBarProps {
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly validationErrorCount?: number;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}

export function StickySaveBar({
  dirty,
  saving,
  validationErrorCount = 0,
  onSave,
  onDiscard,
}: StickySaveBarProps) {
  if (!dirty) return null;

  return (
    <div
      role="region"
      aria-label="Unsaved settings changes"
      aria-live="polite"
      className="sticky bottom-4 z-30 mt-6 rounded-[8px] border border-strong bg-elevated px-4 py-3 shadow-grounded flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5 text-[13px]">
        <span
          aria-hidden="true"
          className="w-2 h-2 rounded-full bg-action shrink-0"
        />
        <span className="font-medium text-ink-primary">
          You have unsaved changes
        </span>
        {validationErrorCount > 0 && (
          <span className="inline-flex items-center gap-1 text-status-critical-fg text-[12px]">
            <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {validationErrorCount} field{validationErrorCount === 1 ? "" : "s"} need attention
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
          Discard
        </Button>
        <Button
          type="button"
          size="sm"
          loading={saving}
          disabled={validationErrorCount > 0}
          onClick={onSave}
        >
          Save changes
        </Button>
      </div>
    </div>
  );
}
