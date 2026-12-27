"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Building2, RefreshCw, ShieldAlert } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { getStoredWorkspaceId, setStoredWorkspaceId } from "@/lib/auth";
import { BrandMark } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: string;
  data_region: string;
  role?: string | null;
  updated_at: string;
}

export default function WorkspacesDirectoryPage() {
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [wsRes, meRes] = await Promise.all([
        apiJson<unknown>("/api/v1/workspaces?limit=50"),
        apiJson<{ workspace_id: string }>("/api/v1/auth/me").catch(() => null),
      ]);
      const items = normalizeList<WorkspaceRecord>(wsRes);
      setWorkspaces(items);
      const currentStored = getStoredWorkspaceId() || meRes?.workspace_id || items[0]?.id || "";
      setSelectedId(currentStored);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspaces.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  function enterWorkspace(wsId: string, wsStatus: string) {
    setSelectedId(wsId);
    setStoredWorkspaceId(wsId);
    if (wsStatus === "suspended") {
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

        {error && (
          <div
            role="alert"
            className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </span>
            <Button variant="outline" size="sm" onClick={() => void loadWorkspaces()}>
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        )}

        {loading ? (
          <TableRowsSkeleton rows={3} />
        ) : workspaces.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No workspaces found"
            description="Create a new workspace to isolate targets, findings, and audit reports."
            action={
              <Link
                href="/onboarding"
                className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover"
              >
                Create workspace
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {workspaces.map((ws) => {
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
                      <div>
                        Role: <strong className="text-ink-primary capitalize">{ws.role || "member"}</strong>
                      </div>
                      <div>Region: {ws.data_region}</div>
                      <div className="text-ink-muted">Updated {formatDateUtc(ws.updated_at)}</div>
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
                        <span>{active ? "Active · Open console" : "Switch workspace"}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
