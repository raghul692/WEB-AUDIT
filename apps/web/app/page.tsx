"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe } from "lucide-react";
import { PublicShell } from "@/components/shells/public-shell";
import { BentoTelemetryGrid } from "@/components/landing/bento-telemetry-grid";
import { Engine3DShowcase } from "@/components/landing/engine-3d-showcase";
import { InstrumentPreview } from "@/components/landing/instrument-preview";
import { SsrfTopologyFlow } from "@/components/landing/ssrf-topology-flow";
import { hasSessionCookie, purgeLegacyStoredToken } from "@/lib/auth";
import { quickUrlSchema } from "@/lib/validators";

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
      {/* 1. Hero Stage with masked architectural blueprint grid */}
      <div className="relative overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hero-blueprint-grid [mask-image:radial-gradient(ellipse_90%_80%_at_50%_20%,#000_50%,transparent_100%)]"
        />

        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-7">
          <section className="pt-10 pb-14 sm:pt-14 sm:pb-20 lg:pt-16 lg:pb-24 grid grid-cols-1 lg:grid-cols-[43fr_57fr] gap-10 lg:gap-12 items-center">
            <div>
              <div className="section-label mb-3.5">Bounded passive web auditing · Free to run</div>
              <h1 className="font-display text-[clamp(2.2rem,4.1vw,3.55rem)] font-semibold text-ink-primary tracking-[-0.035em] leading-[1.06]">
                Audit web security and speed with proof you can verify.
              </h1>
              <p className="mt-4 text-[15.5px] sm:text-[16.5px] text-ink-secondary max-w-[46ch] leading-[1.6]">
                Run isolated Playwright and HTTP checks behind an SSRF gate, with redacted evidence and honest{" "}
                <span className="text-ink-primary font-medium">Not tested</span> coverage telemetry.
              </p>

              {/* Quick Audit Launch Console */}
              <form onSubmit={handleQuickAudit} className="mt-7 space-y-2 max-w-[500px]">
                <label htmlFor="quick-audit-url" className="block text-[13px] font-medium text-ink-secondary">
                  Website URL to audit
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5 p-1.5 rounded-inner bg-sheet border border-subtle shadow-grounded">
                  <div className="flex-1 flex items-center gap-2.5 px-3 rounded-control bg-code border border-strong hover:border-ink-muted focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus">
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
                      className="w-full h-10 min-h-[44px] sm:min-h-[40px] bg-transparent text-[16px] md:text-[13.5px] font-mono text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 sm:h-10 min-h-[44px] sm:min-h-[40px] px-4 rounded-control bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover active:-translate-y-[1px] active:scale-[0.98] transition-all duration-quick inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Start free audit</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
                {urlError && (
                  <p className="text-[12.5px] text-status-critical-fg pt-0.5" role="alert">
                    {urlError}
                  </p>
                )}
              </form>

              <div className="mt-5 flex flex-wrap items-center gap-4">
                <Link
                  href={isSignedIn ? "/dashboard" : "/register"}
                  className="inline-flex items-center justify-center h-10 min-h-[44px] sm:min-h-[38px] px-4 rounded-control border border-strong text-[13.5px] font-medium text-ink-primary hover:bg-interactive active:scale-[0.98] transition-all duration-quick"
                >
                  {isSignedIn ? "Open console" : "Create workspace"}
                </Link>
                <a
                  href="#engines"
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] px-1 text-[13.5px] font-medium text-accent hover:underline underline-offset-4 transition-colors duration-quick"
                >
                  Explore 3D engine stack
                </a>
              </div>
            </div>

            <InstrumentPreview />
          </section>
        </div>
      </div>

      {/* Main Content Sections */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7">
        {/* 2. Interactive SSRF & Isolation Architecture */}
        <SsrfTopologyFlow />

        {/* 3. Asymmetric Bento Telemetry & Artifacts */}
        <BentoTelemetryGrid />

        {/* 4. Interactive 3D Engine Architecture */}
        <Engine3DShowcase />

        {/* 5. Closing Architectural CTA */}
        <section aria-label="Get started" className="py-10 pb-16 border-t border-subtle">
          <div className="rounded-outer border border-subtle bg-sheet px-6 py-8 sm:px-9 sm:py-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-1.5 max-w-[60ch]">
              <div className="section-label">Free bounded auditing</div>
              <h2 className="font-display text-[22px] sm:text-[26px] font-semibold text-ink-primary leading-[1.15]">
                Start inspecting your surface with verifiable evidence.
              </h2>
              <p className="text-[14.5px] text-ink-secondary leading-[1.6]">
                Create a workspace to launch bounded public checks, inspect redacted diffs, and export SHA-256 frozen PDF reports.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href={isSignedIn ? "/dashboard" : "/register"}
                className="inline-flex items-center justify-center h-10 min-h-[44px] sm:min-h-[40px] px-5 rounded-control bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover active:-translate-y-[1px] active:scale-[0.98] transition-all duration-quick whitespace-nowrap"
              >
                {isSignedIn ? "Open console" : "Create workspace"}
              </Link>
              <Link
                href="/trust/security"
                className="inline-flex items-center justify-center h-10 min-h-[44px] sm:min-h-[40px] px-4 rounded-control border border-strong text-[13.5px] font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick whitespace-nowrap"
              >
                Security architecture
              </Link>
            </div>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
