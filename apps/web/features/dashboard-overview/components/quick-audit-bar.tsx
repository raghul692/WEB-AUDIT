"use client";

import React, { useEffect, useId, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Globe, Lock } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { quickUrlSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";

export function QuickAuditBar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const quickUrlId = useId();
  const quickAuthId = useId();

  const [quickUrl, setQuickUrl] = useState("");
  const [quickAuth, setQuickAuth] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    const paramUrl = searchParams.get("quick_url");
    const storedUrl =
      typeof window !== "undefined" ? window.sessionStorage.getItem("wa_pending_quick_url") : null;
    if (paramUrl) setQuickUrl(paramUrl);
    else if (storedUrl) setQuickUrl(storedUrl);
  }, [searchParams]);

  async function handleQuickStart(e: React.FormEvent) {
    e.preventDefault();
    setQuickError("");
    const parsed = quickUrlSchema.safeParse({ url: quickUrl });
    if (!parsed.success) {
      setQuickError(parsed.error.errors[0]?.message || "Enter a valid website URL.");
      return;
    }
    if (!quickAuth) {
      setQuickError("Confirm ownership or permission before launching a scan.");
      return;
    }

    setLaunching(true);
    try {
      const res = await apiJson<{ scan_id: string }>("/api/v1/scans/quick-start", {
        method: "POST",
        headers: { "Idempotency-Key": `quick-${Date.now()}` },
        body: JSON.stringify({
          url: parsed.data.url,
          mode: "public",
          confirmation: { authorized: true },
        }),
      });
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("wa_pending_quick_url");
      }
      router.push(`/dashboard/scan/${res.scan_id}`);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : "Quick audit failed.");
    } finally {
      setLaunching(false);
    }
  }

  return (
    <form
      onSubmit={handleQuickStart}
      aria-label="Quick URL scan form"
      className="rounded-inner bg-sheet border border-subtle p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={quickUrlId} className="font-display text-sm font-semibold text-ink-primary">
          Quick public audit
        </label>
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <Lock className="w-3.5 h-3.5 text-status-verified-fg" strokeWidth={1.65} aria-hidden="true" />
          <span>Up to 100 pages · Depth 4 · Private networks blocked</span>
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex-1 flex items-center gap-2.5 px-3 rounded-control bg-code border border-strong hover:border-ink-muted focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus">
          <Globe className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.65} aria-hidden="true" />
          <input
            id={quickUrlId}
            type="text"
            value={quickUrl}
            onChange={(e) => {
              setQuickUrl(e.target.value);
              setQuickError("");
            }}
            placeholder="https://example.com"
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] bg-transparent text-[16px] md:text-sm font-mono text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
          />
        </div>
        <Button type="submit" variant="outline" loading={launching} className="shrink-0">
          <span>Launch Quick Audit</span>
          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>

      <label
        htmlFor={quickAuthId}
        className="flex items-start gap-2.5 min-h-[44px] sm:min-h-[28px] py-1 text-xs text-ink-secondary cursor-pointer"
      >
        <input
          id={quickAuthId}
          type="checkbox"
          checked={quickAuth}
          onChange={(e) => {
            setQuickAuth(e.target.checked);
            if (e.target.checked) setQuickError("");
          }}
          className="mt-0.5 shrink-0"
        />
        <span>
          I own this target or have explicit authorization to run a bounded, non-destructive public inspection.
        </span>
      </label>

      {quickError && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
          role="alert"
        >
          {quickError}
        </div>
      )}
    </form>
  );
}
