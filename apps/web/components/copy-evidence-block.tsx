"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyTextSafe } from "@/lib/clipboard";

export interface CopyEvidenceBlockProps {
  readonly label: string;
  readonly data: unknown;
}

export function CopyEvidenceBlock({ label, data }: CopyEvidenceBlockProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const formatted = typeof data === "string" ? data : JSON.stringify(data, null, 2);

  async function handleCopy() {
    const result = await copyTextSafe(formatted);
    setCopyStatus(result.ok ? "copied" : "error");
    setTimeout(() => setCopyStatus("idle"), 2000);
  }

  return (
    <div className="bg-code border border-subtle rounded-control overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-subtle bg-code-head">
        <span className="text-xs font-medium text-ink-secondary">{label} · Redacted</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-live="polite"
          className="inline-flex items-center justify-center gap-1.5 min-h-[28px] min-w-[28px] text-xs font-medium text-accent hover:text-ink-primary px-2 py-0.5 rounded-tag border border-strong hover:bg-interactive transition-colors duration-quick"
        >
          {copyStatus === "copied" ? (
            <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {copyStatus === "copied"
            ? "Copied"
            : copyStatus === "error"
            ? "Select manually"
            : "Copy"}
        </button>
      </div>
      <pre className="p-3 text-xs font-mono text-ink-secondary overflow-x-auto whitespace-pre-wrap break-words max-h-80 leading-relaxed">
        {formatted}
      </pre>
    </div>
  );
}
