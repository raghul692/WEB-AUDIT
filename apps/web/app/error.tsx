"use client";

import React from "react";
import Link from "next/link";
import { BrandMark } from "@/components/ui/brand-mark";
import { ErrorBoundaryPanel } from "@/components/ui/error-boundary-panel";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex flex-col">
      <header className="h-14 px-6 border-b border-subtle flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2.5 text-[14px] font-semibold">
          <BrandMark size={24} />
          <span>Website Audit</span>
        </Link>
        <Link
          href="/dashboard"
          className="inline-flex items-center min-h-[32px] text-[13.5px] text-ink-secondary hover:text-ink-primary"
        >
          Overview →
        </Link>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">
        <ErrorBoundaryPanel
          kind="500_fault"
          requestId={error?.digest || "ref_unavailable"}
          onRetry={reset}
        />
      </main>
    </div>
  );
}
