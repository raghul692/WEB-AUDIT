"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, ShieldCheck, X } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { hasSessionCookie, purgeLegacyStoredToken } from "@/lib/auth";

export interface PublicShellProps {
  readonly children: React.ReactNode;
}

const PUBLIC_NAV = [
  { href: "/#architecture", label: "Architecture", matchPrefix: "/#architecture" },
  { href: "/#engines", label: "3D Engines", matchPrefix: "/#engines" },
  { href: "/trust", label: "Trust Center", matchPrefix: "/trust" },
  { href: "/trust/security", label: "Security", matchPrefix: "/trust/security" },
] as const;

const FOOTER_PLATFORM_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/#architecture", label: "SSRF Architecture" },
  { href: "/#engines", label: "3D Engine Stack" },
  { href: "/#quick-audit-url", label: "Quick Surface Audit" },
] as const;

const FOOTER_GOVERNANCE_LINKS = [
  { href: "/trust", label: "Trust Center" },
  { href: "/trust/security", label: "Security Architecture" },
  { href: "/terms", label: "Terms & Responsible Use" },
  { href: "/privacy", label: "Privacy Policy & DPA" },
] as const;

const FOOTER_RUNTIME_SPECS = [
  "Read-only worker-public",
  "SSRF egress-proxy gate",
  "SHA-256 frozen PDFs",
  "Zero billing lock-in",
] as const;

function isNavActive(pathname: string, item: (typeof PUBLIC_NAV)[number]): boolean {
  if (item.href === "/trust") return pathname === "/trust";
  if (item.href === "/trust/security") return pathname === "/trust/security";
  return false;
}

export function PublicShell({ children }: PublicShellProps) {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    purgeLegacyStoredToken();
    setSignedIn(hasSessionCookie());
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex flex-col overflow-x-clip">
      <header className="sticky top-0 z-40 h-16 glass-instrument border-b border-subtle">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-7 h-full flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              className="md:hidden h-11 w-11 shrink-0 rounded-control border border-strong flex items-center justify-center text-ink-primary hover:bg-interactive transition-colors duration-quick"
            >
              {mobileOpen ? (
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-2 sm:gap-2.5 min-h-[44px] sm:min-h-[36px] min-w-0 text-[13.5px] sm:text-[15px] font-display font-semibold tracking-[-0.02em] text-ink-primary rounded-control"
            >
              <BrandMark size={24} />
              <span className="truncate">Website Audit</span>
            </Link>
          </div>

          <nav className="hidden md:flex items-center gap-1 text-[13.5px]" aria-label="Primary">
            {PUBLIC_NAV.map((item) => {
              const active = isNavActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "px-3 py-1.5 rounded-control bg-interactive text-ink-primary font-medium min-h-[34px] inline-flex items-center whitespace-nowrap"
                      : "px-3 py-1.5 rounded-control text-ink-secondary hover:text-ink-primary hover:bg-rail transition-colors duration-quick min-h-[34px] inline-flex items-center whitespace-nowrap"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {signedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-4 rounded-control bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover active:scale-[0.98] transition-all duration-quick whitespace-nowrap"
              >
                Open console
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-flex items-center justify-center min-h-[36px] px-3 rounded-control text-[13.5px] font-medium text-ink-secondary hover:text-ink-primary hover:bg-rail transition-colors duration-quick whitespace-nowrap"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-2.5 sm:px-4 rounded-control bg-action text-action-ink text-[12.5px] sm:text-[13.5px] font-semibold hover:bg-action-hover active:scale-[0.98] transition-all duration-quick whitespace-nowrap"
                >
                  Start free audit
                </Link>
              </>
            )}
          </div>
        </div>

        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden bg-rail border-b border-subtle px-4 py-3 flex flex-col gap-1"
          >
            {PUBLIC_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] px-3 py-2.5 rounded-control text-[14px] text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center"
              >
                {item.label}
              </Link>
            ))}
            {!signedIn && (
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] px-3 py-2.5 rounded-control text-[14px] text-accent hover:bg-interactive inline-flex items-center"
              >
                Sign in
              </Link>
            )}
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-subtle bg-rail/60">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-12 lg:py-14 space-y-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.45fr_1fr_1fr_1.1fr] gap-8 lg:gap-10">
            <div className="space-y-3 max-w-[36ch]">
              <Link
                href="/"
                className="inline-flex items-center gap-2.5 text-[15px] font-display font-semibold tracking-[-0.02em] text-ink-primary"
              >
                <BrandMark size={24} />
                <span>Website Audit</span>
              </Link>
              <p className="text-[13.5px] text-ink-secondary leading-[1.6]">
                Evidence-driven website security, performance, and accessibility auditing with SSRF isolation and honest Not tested coverage reporting.
              </p>
            </div>

            <div className="space-y-3">
              <div className="section-label">Platform</div>
              <ul className="space-y-2 text-[13.5px]">
                {FOOTER_PLATFORM_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-ink-secondary hover:text-ink-primary transition-colors duration-quick inline-flex items-center min-h-[36px] sm:min-h-[28px]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <div className="section-label">Governance &amp; Legal</div>
              <ul className="space-y-2 text-[13.5px]">
                {FOOTER_GOVERNANCE_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-ink-secondary hover:text-ink-primary transition-colors duration-quick inline-flex items-center min-h-[36px] sm:min-h-[28px]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <div className="section-label">Verified Runtime Bounds</div>
              <ul className="space-y-2 text-[13px] text-ink-secondary">
                {FOOTER_RUNTIME_SPECS.map((spec) => (
                  <li key={spec} className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
                    <span>{spec}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-subtle flex flex-wrap items-center justify-between gap-4 text-[12.5px] text-ink-muted">
            <span>Website Audit · Bounded passive web inspection</span>
            <span className="font-mono text-[11.5px]">
              100 pages · Depth 4 · 500 req · 15m cap
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
