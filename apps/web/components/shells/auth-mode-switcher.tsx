import React from "react";
import Link from "next/link";

export interface AuthModeSwitcherProps {
  readonly active: "login" | "register";
  readonly quickUrl?: string;
  readonly returnTo?: string;
}

function buildQuery(quickUrl?: string, returnTo?: string): string {
  const params = new URLSearchParams();
  if (quickUrl) params.set("quick_url", quickUrl);
  if (returnTo && returnTo !== "/dashboard") params.set("returnTo", returnTo);
  const str = params.toString();
  return str ? `?${str}` : "";
}

export function AuthModeSwitcher({ active, quickUrl, returnTo }: AuthModeSwitcherProps) {
  const qs = buildQuery(quickUrl, returnTo);

  return (
    <nav
      aria-label="Authentication mode"
      className="grid grid-cols-2 p-1 rounded-[8px] bg-code border border-subtle gap-1"
    >
      <Link
        href={`/login${qs}`}
        aria-current={active === "login" ? "page" : undefined}
        className={`h-8 min-h-[44px] sm:min-h-[32px] rounded-[6px] text-[13px] font-medium flex items-center justify-center transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
          active === "login"
            ? "bg-interactive text-ink-primary border border-subtle shadow-sm"
            : "text-ink-secondary hover:text-ink-primary border border-transparent"
        }`}
      >
        Sign in
      </Link>
      <Link
        href={`/register${qs}`}
        aria-current={active === "register" ? "page" : undefined}
        className={`h-8 min-h-[44px] sm:min-h-[32px] rounded-[6px] text-[13px] font-medium flex items-center justify-center transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
          active === "register"
            ? "bg-interactive text-ink-primary border border-subtle shadow-sm"
            : "text-ink-secondary hover:text-ink-primary border border-transparent"
        }`}
      >
        Create workspace
      </Link>
    </nav>
  );
}
