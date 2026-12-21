import React from "react";
import { Info } from "lucide-react";

export const PREVIEW_MODE_COPY =
  "Preview mode · changes stay in this session until backend service is connected";

export interface PreviewBannerProps {
  readonly message?: string;
  readonly className?: string;
}

export function PreviewBanner({
  message = PREVIEW_MODE_COPY,
  className = "",
}: PreviewBannerProps) {
  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-control bg-accent-soft border border-accent-border text-xs text-ink-primary ${className}`}
    >
      <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
      <p className="leading-relaxed">{message}</p>
    </div>
  );
}
