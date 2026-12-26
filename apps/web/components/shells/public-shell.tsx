"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { hasSessionCookie, purgeLegacyStoredToken } from "@/lib/auth";

export interface PublicShellProps {
  readonly children: React.ReactNode;
}

const PUBLIC_NAV = [
  { href: "/pricing", label: "Pricing" },
  { href: "/trust", label: "Trust Center" },
  { href: "/demo", label: "Live demo" },
];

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
    <div className="min-h-screen bg-canvas text-ink-primary flex flex-col">
      <header className="sticky top-0 z-40 h-[58px] bg-canvas border-b border-subtle">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-7 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              className="md:hidden h-11 w-11 rounded-[6px] border border-strong flex items-center justify-center text-ink-primary hover:bg-interactive"
            >
              {mobileOpen ? (
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 min-h-[36px] text-[14.5px] font-semibold text-ink-primary rounded-[6px]"
            >
              <BrandMark size={24} />
              <span className="whitespace-nowrap">Website Audit</span>
            </Link>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-[13.5px]" aria-label="Primary">
            {PUBLIC_NAV.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "text-ink-primary font-semibold min-h-[32px] inline-flex items-center"
                      : "text-ink-secondary hover:text-ink-primary transition-colors duration-quick min-h-[32px] inline-flex items-center"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {signedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-4 rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover transition-colors duration-quick whitespace-nowrap"
              >
                Open console
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-flex items-center justify-center min-h-[36px] px-2.5 rounded-[6px] text-[13.5px] font-medium text-ink-secondary hover:text-ink-primary transition-colors duration-quick whitespace-nowrap"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-4 rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover transition-colors duration-quick whitespace-nowrap"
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
                className="min-h-[44px] px-3 py-2.5 rounded-[6px] text-[14px] text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center"
              >
                {item.label}
              </Link>
            ))}
            {!signedIn && (
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] px-3 py-2.5 rounded-[6px] text-[14px] text-accent hover:bg-interactive inline-flex items-center"
              >
                Sign in
              </Link>
            )}
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-subtle bg-canvas">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-7 flex flex-wrap items-center justify-between gap-4 text-[13px] text-ink-muted">
          <span>Website Audit · Evidence-driven security &amp; quality inspection</span>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/pricing" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
              Pricing
            </Link>
            <Link href="/trust" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
              Trust Center
            </Link>
            <Link href="/trust/security" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
              Security
            </Link>
            <Link href="/terms" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
              Terms
            </Link>
            <Link href="/privacy" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
              Privacy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
