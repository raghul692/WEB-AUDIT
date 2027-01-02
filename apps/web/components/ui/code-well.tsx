"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyTextSafe } from "@/lib/clipboard";

export interface CodeLine {
  readonly text: string;
  readonly variant?: "default" | "err" | "fix";
}

export interface CodeWellProps {
  readonly lines: readonly CodeLine[];
  readonly label?: string;
  readonly copyable?: boolean;
}

const REDACTED_SPLIT_REGEX = /(\[redacted\])/gi;

export function CodeWell({ lines, label, copyable = true }: CodeWellProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");

  async function handleCopy() {
    const raw = lines.map((l) => l.text).join("\n");
    const result = await copyTextSafe(raw);
    setCopyStatus(result.ok ? "copied" : "error");
    setTimeout(() => setCopyStatus("idle"), 2000);
  }

  return (
    <div className="rounded-control bg-code border border-subtle overflow-hidden">
      {(label || copyable) && (
        <div className="px-3 py-1.5 border-b border-subtle bg-code-head flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-ink-muted tracking-wider">
            {label || "Sanitized Output"}
          </span>
          {copyable && (
            <button
              type="button"
              onClick={handleCopy}
              aria-live="polite"
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[28px] min-w-[36px] sm:min-w-[28px] text-xs font-medium text-ink-secondary hover:text-ink-primary px-2 py-1 rounded-tag hover:bg-interactive transition-colors duration-quick"
            >
              {copyStatus === "copied" ? (
                <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copyStatus === "copied"
                ? "Copied"
                : copyStatus === "error"
                ? "Copy failed"
                : "Copy"}
            </button>
          )}
        </div>
      )}
      <div className="py-2.5 px-3 font-mono text-xs leading-relaxed overflow-x-auto tabular-nums">
        {lines.map((line, i) => {
          const rowClass =
            line.variant === "err"
              ? "bg-status-critical-bg border-l-2 border-status-critical-fg text-status-critical-fg"
              : line.variant === "fix"
              ? "bg-status-verified-bg border-l-2 border-status-verified-fg text-status-verified-fg"
              : "border-l-2 border-transparent text-ink-secondary";

          const parts = line.text.split(REDACTED_SPLIT_REGEX);
          return (
            <div key={i} className={`grid grid-cols-[24px_minmax(0,1fr)] gap-2 px-1.5 py-0.5 min-w-0 ${rowClass}`}>
              <span className="text-ink-muted select-none">{i + 1}</span>
              <span className="min-w-0 whitespace-pre-wrap break-all [overflow-wrap:anywhere]">
                {parts.map((part, pIdx) =>
                  part.toLowerCase() === "[redacted]" ? (
                    <span
                      key={pIdx}
                      className="inline-block bg-interactive border border-subtle rounded-tag px-1.5 text-[11px] text-ink-muted mx-0.5"
                    >
                      {part}
                    </span>
                  ) : (
                    <React.Fragment key={pIdx}>{part}</React.Fragment>
                  )
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
