import React from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { BrandMark } from "@/components/ui/brand-mark";
import { ErrorBoundaryPanel } from "@/components/ui/error-boundary-panel";

export default async function NotFoundPage() {
  const cookieStore = await cookies();
  const hasSession = Boolean(
    cookieStore.get("access_token")?.value ||
      cookieStore.get("refresh_token")?.value ||
      cookieStore.get("wa_csrf")?.value
  );

  return (
    <div className="min-h-screen bg-canvas hero-blueprint-grid text-ink-primary flex flex-col">
      <header className="h-14 px-6 glass-instrument border-b border-subtle flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2.5 text-[14px] font-display font-semibold">
          <BrandMark size={24} />
          <span>Website Audit</span>
        </Link>
        <div className="flex items-center gap-3">
          {hasSession ? (
            <Link
              href="/dashboard"
              prefetch={false}
              className="inline-flex items-center min-h-[32px] text-[13.5px] text-accent hover:underline"
            >
              Overview →
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center min-h-[32px] text-[13px] text-ink-secondary hover:text-ink-primary"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">
        <ErrorBoundaryPanel
          kind="404_missing"
          primaryHref={hasSession ? "/dashboard/projects" : "/"}
          primaryLabel={hasSession ? "Browse Projects" : "Back to Home"}
          hideReferenceCard={!hasSession}
        />
      </main>
    </div>
  );
}
