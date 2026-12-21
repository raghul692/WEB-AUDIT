"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, ShieldAlert } from "lucide-react";
import { WORKSPACES_DIRECTORY_PREVIEW } from "@/data/governance-preview";
import { setStoredWorkspaceId } from "@/lib/auth";
import { PreviewBanner } from "@/components/preview-banner";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";

export default function WorkspacesDirectoryPage() {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(WORKSPACES_DIRECTORY_PREVIEW[0].id);

  function enterWorkspace(wsId: string, status: string) {
    setSelectedId(wsId);
    setStoredWorkspaceId(wsId);
    if (status === "suspended") {
      router.push("/workspace-suspended");
      return;
    }
    router.push("/dashboard");
  }

  return (
    <div className="min-h-screen bg-canvas text-ink-primary px-4 sm:px-8 py-10">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-subtle">
          <Link href="/" className="inline-flex items-center gap-2.5 text-ink-primary font-semibold">
            <BrandMark size={26} />
            <span>Website Audit</span>
          </Link>
          <Link href="/dashboard" className="text-xs text-accent hover:underline">
            Return to Overview →
          </Link>
        </header>

        <div>
          <span className="section-label">Multi-Workspace Directory</span>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
            Select a workspace
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Each workspace enforces strict tenant isolation, scoped RBAC roles, and independent target verification proofs.
          </p>
        </div>

        <PreviewBanner message="Preview mode · sample workspace directory shown until multi-workspace switcher endpoints are connected." />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {WORKSPACES_DIRECTORY_PREVIEW.map((ws) => {
            const active = selectedId === ws.id;
            return (
              <div
                key={ws.id}
                className={`rounded-inner bg-sheet border p-5 flex flex-col justify-between gap-4 ${
                  active ? "border-accent-border" : "border-subtle"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Building2 className="w-4 h-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                    <span
                      className={`px-2 py-0.5 rounded-tag border text-[11px] font-medium capitalize ${
                        ws.status === "active"
                          ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                          : "bg-status-medium-bg border-status-medium-border text-status-medium-fg"
                      }`}
                    >
                      {ws.status}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-ink-primary">{ws.name}</h2>
                  <p className="font-mono text-xs text-ink-muted">{ws.slug}</p>
                  <div className="text-xs text-ink-secondary space-y-0.5 pt-1 tabular-nums">
                    <div>Role: <strong className="text-ink-primary capitalize">{ws.role}</strong> · {ws.plan}</div>
                    <div>{ws.targetCount} targets · {ws.memberCount} members</div>
                    <div className="text-ink-muted">Active {ws.lastActiveUtc}</div>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={ws.status === "suspended" ? "outline" : "default"}
                  onClick={() => enterWorkspace(ws.id, ws.status)}
                  className="w-full"
                >
                  {ws.status === "suspended" ? (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>View suspension notice</span>
                    </>
                  ) : (
                    <>
                      <span>Open workspace</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
