"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";
import { CodeWell } from "@/components/ui/code-well";
import { hasSessionCookie, purgeLegacyStoredToken } from "@/lib/auth";
import { quickUrlSchema } from "@/lib/validators";

const CAPABILITIES = [
  {
    title: "Domain-verified scope",
    description:
      "Every deep target requires DNS TXT or HTML .well-known verification before scanning begins, with strict outbound IP filtering to block private networks and metadata endpoints.",
  },
  {
    title: "Honest coverage reporting",
    description:
      "Security Posture Index and audit coverage are tracked strictly separately. Checks that cannot run due to missing credentials or specs are labeled Not tested instead of passed.",
  },
  {
    title: "Redacted evidence & retests",
    description:
      "Captured headers, cookies, and payloads automatically redact sensitive tokens inline so you can share frozen, SHA-256 verified report snapshots safely.",
  },
] as const;

export default function LandingPage() {
  const router = useRouter();
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState("");
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    purgeLegacyStoredToken();
    setIsSignedIn(hasSessionCookie());
  }, []);

  function handleQuickAudit(e: React.FormEvent) {
    e.preventDefault();
    setUrlError("");
    const parsed = quickUrlSchema.safeParse({ url: urlInput });
    if (!parsed.success) {
      setUrlError(parsed.error.errors[0]?.message || "Enter a valid website URL");
      return;
    }
    const cleanUrl = parsed.data.url;
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("wa_pending_quick_url", cleanUrl);
    }
    const encoded = encodeURIComponent(cleanUrl);
    router.push(isSignedIn ? `/dashboard?quick_url=${encoded}` : `/login?quick_url=${encoded}`);
  }

  return (
    <PublicShell>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7">
        {/* Asymmetric editorial hero */}
        <section className="py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-[45fr_55fr] gap-10 lg:gap-12 items-center">
          <div>
            <div className="section-label mb-3.5">Website security &amp; quality auditing</div>
            <h1 className="text-[32px] sm:text-[42px] font-semibold text-ink-primary tracking-[-0.03em] leading-[1.1]">
              Security audits backed by reproducible evidence.
            </h1>
            <p className="mt-4 text-[15px] text-ink-secondary max-w-[48ch] leading-[1.6]">
              Verify domain ownership, run 15 audit engines, and share redacted proof with your engineering team.
            </p>

            {/* Quick Audit URL Launch */}
            <form onSubmit={handleQuickAudit} className="mt-6 space-y-2 max-w-[480px]">
              <label htmlFor="quick-audit-url" className="block text-[13px] font-medium text-ink-secondary">
                Website URL to audit
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 rounded-[6px] bg-code border border-strong hover:border-ink-muted focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus">
                  <Globe className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <input
                    id="quick-audit-url"
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setUrlError("");
                    }}
                    placeholder="https://example.com"
                    className="w-full h-10 min-h-[44px] sm:min-h-[40px] bg-transparent text-[13.5px] font-mono text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 min-h-[44px] sm:min-h-[40px] px-4 rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover transition-colors duration-quick inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span>Start free audit</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
              {urlError && (
                <p className="text-[12.5px] text-status-critical-fg" role="alert">
                  {urlError}
                </p>
              )}
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-4">
              <Link
                href={isSignedIn ? "/dashboard" : "/register"}
                className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-[6px] border border-strong text-[13.5px] font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick"
              >
                {isSignedIn ? "Open console" : "Create workspace"}
              </Link>
              <Link
                href="/demo"
                className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] px-1 text-[13.5px] font-medium text-accent hover:underline underline-offset-4 transition-colors duration-quick"
              >
                Explore live demo
              </Link>
            </div>

            <p className="mt-3 text-xs text-ink-muted tabular-nums">
              Up to 100 pages · Profile snapshot depth · Private networks blocked
            </p>
          </div>

          {/* Sample Product Preview Frame */}
          <div
            className="rounded-[10px] bg-sheet border border-subtle shadow-grounded p-2"
            aria-label="Sample product preview"
          >
            <div className="px-2.5 pb-2 pt-0.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] bg-status-medium-bg border border-status-medium-border text-[11.5px] font-medium text-status-medium-fg">
                Sample preview
              </span>
              <span className="text-[12px] text-ink-muted">Illustrative report output</span>
            </div>

            <div className="rounded-[8px] bg-canvas border border-subtle overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-subtle flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-secondary">
                <span className="font-mono text-ink-primary">example-store.com</span>
                <div className="flex flex-wrap items-center gap-4 text-[12px] tabular-nums">
                  <span>
                    Security Posture Index{" "}
                    <strong className="text-ink-primary font-semibold">68 / 100</strong>
                  </span>
                  <span>
                    Coverage <strong className="text-ink-primary font-semibold">84%</strong>
                  </span>
                </div>
              </div>

              <div className="px-3.5 py-2.5 border-b border-subtle flex items-center justify-between gap-3 text-[13px]">
                <span className="inline-flex items-center gap-2 text-ink-primary font-medium min-w-0 truncate">
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true" className="shrink-0 text-status-critical-fg">
                    <path d="M4 0.5L7.5 4L4 7.5L0.5 4Z" fill="currentColor" />
                  </svg>
                  <span className="truncate">Missing Content-Security-Policy on auth callback</span>
                </span>
                <span className="font-mono text-[11.5px] text-ink-muted shrink-0">HDR-CSP-001</span>
              </div>

              <div className="px-3.5 py-2.5 border-b border-subtle flex items-center justify-between gap-3 text-[13px]">
                <span className="inline-flex items-center gap-2 text-ink-primary font-medium min-w-0 truncate">
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true" className="shrink-0 text-status-high-fg">
                    <path d="M4 0.8L7.4 7H0.6Z" fill="currentColor" />
                  </svg>
                  <span className="truncate">Session cookie lacks SameSite=Lax attribute</span>
                </span>
                <span className="untested-chip shrink-0">1 check Not tested</span>
              </div>

              <div className="p-2.5 bg-code">
                <CodeWell
                  copyable={false}
                  lines={[
                    { text: "strict-transport-security: max-age=31536000" },
                    { text: "- content-security-policy: (missing header)", variant: "err" },
                    { text: "+ content-security-policy: default-src 'self'", variant: "fix" },
                    { text: "authorization: [redacted]" },
                  ]}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Editorial Capability Rows */}
        <section className="border-t border-subtle pb-12" aria-label="Core capabilities">
          {CAPABILITIES.map((cap) => (
            <div
              key={cap.title}
              className="py-7 border-b border-subtle grid grid-cols-1 lg:grid-cols-[35fr_65fr] gap-2 lg:gap-8 items-baseline"
            >
              <h2 className="text-[15.5px] font-semibold text-ink-primary">{cap.title}</h2>
              <p className="text-[14.5px] text-ink-secondary max-w-[65ch] leading-[1.6]">{cap.description}</p>
            </div>
          ))}
        </section>
      </div>
    </PublicShell>
  );
}
