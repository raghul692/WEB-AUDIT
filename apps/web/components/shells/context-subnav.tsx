"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface ContextTabItem {
  readonly href: string;
  readonly label: string;
  readonly badge?: string | number;
  readonly exact?: boolean;
}

export interface ContextSubnavProps {
  readonly items: readonly ContextTabItem[];
  readonly ariaLabel?: string;
}

export function ContextSubnav({
  items,
  ariaLabel = "Contextual navigation",
}: ContextSubnavProps) {
  const pathname = usePathname();
  const activeTabRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const el = activeTabRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [pathname]);

  return (
    <div className="relative border-b border-subtle">
      <nav
        aria-label={ariaLabel}
        className="flex items-center gap-1.5 overflow-x-auto pr-8 [scrollbar-width:thin]"
      >
        {items.map((item) => {
          const isActive = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              ref={isActive ? activeTabRef : undefined}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`relative min-h-[44px] sm:min-h-[38px] px-2.5 py-2 text-[13px] whitespace-nowrap border-b-2 transition-colors duration-quick inline-flex items-center gap-1.5 shrink-0 ${
                isActive
                  ? "text-ink-primary font-semibold border-action"
                  : "text-ink-muted border-transparent hover:text-ink-primary"
              }`}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-tag text-[11px] tabular-nums leading-none ${
                    isActive
                      ? "bg-elevated text-ink-primary"
                      : "bg-rail text-ink-muted"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-canvas to-transparent sm:hidden"
      />
    </div>
  );
}
