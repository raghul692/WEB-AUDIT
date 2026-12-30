"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { BrandMark } from "@/components/ui/brand-mark";

interface MeSummary {
  workspace_id: string;
  workspace_name: string;
  workspace_slug: string;
  workspace_status: string;
}

export default function WorkspaceSuspendedPage() {
  const [me, setMe] = useState<MeSummary | null>(null);

  useEffect(() => {
    apiJson<MeSummary>("/api/v1/auth/me", { skipAuthRedirect: true })
      .then((data) => setMe(data))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-canvas hero-blueprint-grid text-ink-primary flex flex-col justify-between">
      <header className="h-14 px-4 sm:px-8 glass-instrument border-b border-subtle flex items-center justify-between gap-4">
        <Link href="/" className="inline-flex items-center gap-2.5 text-sm font-display font-semibold">
          <BrandMark size={24} />
          <span>Website Audit</span>
        </Link>
        <Link href="/workspaces" className="text-xs text-accent hover:underline">
          Switch workspace →
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="glass-instrument w-full max-w-lg rounded-outer border-t-2 border-t-status-medium-fg p-7 space-y-5 shadow-grounded">
          <div className="flex items-center justify-between gap-2">
            <span className="section-label text-ink-muted">Tenant Status Gate</span>
            <span className="px-2 py-0.5 rounded-tag bg-status-medium-bg border border-status-medium-border text-xs font-medium text-status-medium-fg">
              Workspace suspended
            </span>
          </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-status-medium-fg">
            <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
              Access to {me?.workspace_name || "this workspace"} is paused
            </h1>
          </div>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Scheduled and manual scan dispatches, guest share links, and API keys are temporarily halted pending acceptable-use policy review.
          </p>
        </div>

        <div className="rounded-control bg-code border border-subtle p-3.5 text-xs space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Workspace slug</span>
            <span className="font-mono text-ink-primary">{me?.workspace_slug || "N/A"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Status</span>
            <span className="font-mono text-status-medium-fg">{me?.workspace_status || "suspended"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Data preservation</span>
            <span className="text-ink-secondary">Existing frozen PDFs remain intact</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link
            href="/workspaces"
            className="h-9 px-4 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center"
          >
            Switch workspace
          </Link>
          <Link
            href="/dashboard/settings/deletion"
            prefetch={false}
            className="h-9 px-3.5 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center"
          >
            Deletion &amp; export status
          </Link>
          <Link
            href="/trust/security"
            className="h-9 px-3 text-xs text-accent hover:underline inline-flex items-center"
          >
            Review acceptable-use policy →
          </Link>
        </div>
      </div>
      </main>
    </div>
  );
}
