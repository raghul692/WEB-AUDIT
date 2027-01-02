import React from "react";

export interface BrandMarkProps {
  readonly size?: number;
}

/**
 * Calibrated Warm Graphite instrument mark:
 * circular aperture crosshair bisected by an amber verification rule.
 */
export function BrandMark({ size = 24 }: BrandMarkProps) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-[5px] bg-elevated border border-subtle shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.72)}
        height={Math.round(size * 0.72)}
        viewBox="0 0 18 18"
        fill="none"
        className="text-ink-primary"
      >
        <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.4" />
        <line x1="9" y1="1.5" x2="9" y2="4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="9" y1="13.5" x2="9" y2="16.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="1.5" y1="9" x2="4.5" y2="9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="13.5" y1="9" x2="16.5" y2="9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="5.2" y1="9" x2="12.8" y2="9" stroke="var(--action-primary)" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="9" cy="9" r="1.5" fill="var(--action-primary)" />
      </svg>
    </span>
  );
}
