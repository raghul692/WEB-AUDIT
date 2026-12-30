import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";

export interface AuthSplitShellProps {
  readonly children: React.ReactNode;
  readonly maxWidth?: "compact" | "wide";
  readonly statusBadge?: string;
  /** Deprecated split-aside props retained only for backwards compatibility during cleanup. */
  readonly previewTitle?: string;
  readonly previewBadge?: string;
  readonly previewContent?: React.ReactNode;
}

const FOOTER_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/trust", label: "Trust Center" },
  { href: "/trust/security", label: "Security" },
] as const;

export function AuthSplitShell({
  children,
  maxWidth = "compact",
  statusBadge,
}: AuthSplitShellProps) {
  const cardWidthClass = maxWidth === "wide" ? "max-w-[520px]" : "max-w-[440px]";

  return (
    <div className="min-h-[100dvh] bg-canvas hero-blueprint-grid text-ink-primary flex flex-col justify-between relative overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_50%_at_50%_0%,rgba(226,148,75,0.07),transparent_70%)]"
      />

      <header className="relative z-20 sticky top-0 h-14 px-4 sm:px-8 glass-instrument border-b border-subtle flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 min-h-[36px] text-[14.5px] font-display font-semibold tracking-[-0.02em] text-ink-primary rounded-[6px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <BrandMark size={24} />
          <span>Website Audit</span>
        </Link>

        <nav aria-label="External resources" className="flex items-center gap-1.5 sm:gap-2 text-[12.5px]">
          <Link
            href="/trust"
            className="min-h-[34px] px-2.5 rounded-control text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick whitespace-nowrap"
          >
            Trust Center
          </Link>
          <Link
            href="/trust/security"
            className="hidden sm:inline-flex min-h-[34px] px-2.5 rounded-control text-ink-secondary hover:text-ink-primary hover:bg-interactive items-center transition-colors duration-quick whitespace-nowrap"
          >
            Security
          </Link>
        </nav>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-12">
        <section
          data-testid="auth-stage-card"
          className={`glass-instrument w-full ${cardWidthClass} rounded-outer shadow-grounded p-6 sm:p-8 space-y-5`}
        >
          {statusBadge && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] font-medium text-ink-secondary">
              <ShieldCheck className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
              <span>{statusBadge}</span>
            </div>
          )}
          {children}
        </section>
      </main>

      <footer className="relative z-10 border-t border-subtle bg-rail/60 px-4 sm:px-8 py-4">
        <div className="max-w-[1040px] mx-auto flex flex-wrap items-center justify-between gap-3 text-[12px] text-ink-muted">
          <nav aria-label="Legal and trust links" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {FOOTER_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <span className="font-mono text-[11px] text-ink-muted">
            HttpOnly cookie sessions · SSRF-isolated verification
          </span>
        </div>
      </footer>
    </div>
  );
}
