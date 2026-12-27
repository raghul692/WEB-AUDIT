"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Globe, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";

interface TargetItem {
  id: string;
  project_id: string;
  domain: string;
  url: string;
  environment: string;
  verified: boolean;
  verification_method?: string;
}

export default function GlobalTargetsPage() {
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTargets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await apiJson<unknown>("/api/v1/targets?limit=50");
      setTargets(normalizeList<TargetItem>(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load targets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">
            Targets &amp; Domain Verification
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Exact-host ownership verification is required before running deep or authenticated scans.
          </p>
        </div>
        <Link
          href="/dashboard/projects"
          className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
        >
          Manage via Projects →
        </Link>
      </section>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadTargets()}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : targets.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No target origins registered"
          description="Register a website URL inside a project to verify DNS TXT or HTTPS ownership."
          action={
            <Link
              href="/dashboard/projects"
              className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
            >
              Open Projects
            </Link>
          }
        />
      ) : (
        <>
          {/* Mobile stacked card layout for 320px–767px (zero clipping) */}
          <div className="md:hidden space-y-3">
            {targets.map((t) => (
              <div
                key={t.id}
                className="rounded-inner border border-subtle bg-sheet p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/dashboard/projects/${t.project_id}/targets/${t.id}`}
                      className="font-mono text-sm font-semibold text-ink-primary hover:text-accent hover:underline break-all"
                    >
                      {t.domain}
                    </Link>
                    <div className="font-mono text-xs text-ink-muted truncate mt-0.5">
                      {t.url}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] text-ink-secondary capitalize shrink-0">
                    {t.environment}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-subtle text-xs">
                  {t.verified ? (
                    <span className="inline-flex items-center gap-1.5 text-status-verified-fg font-medium">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Verified ({t.verification_method || "DNS"}) · Public + Deep
                    </span>
                  ) : (
                    <span className="text-status-medium-fg font-medium">
                      Pending verification · Public only
                    </span>
                  )}

                  <Link
                    href={`/dashboard/projects/${t.project_id}/targets`}
                    className="min-h-11 inline-flex items-center text-xs text-accent hover:underline font-medium shrink-0"
                  >
                    {t.verified ? "Inspect / Scope →" : "Verify ownership →"}
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table layout */}
          <div className="hidden md:block rounded-inner border border-subtle bg-sheet overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-left">
              <thead>
                <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                  <th className="py-2.5 px-4">Origin</th>
                  <th className="py-2.5 px-4">Environment</th>
                  <th className="py-2.5 px-4">Verification status</th>
                  <th className="py-2.5 px-4">Allowed profile</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {targets.map((t) => (
                  <tr key={t.id} className="hover:bg-elevated transition-colors duration-quick">
                    <td className="py-3 px-4">
                      <Link
                        href={`/dashboard/projects/${t.project_id}/targets/${t.id}`}
                        className="font-mono text-ink-primary hover:text-accent hover:underline block"
                      >
                        {t.domain}
                      </Link>
                      <div className="font-mono text-xs text-ink-muted truncate max-w-xs">{t.url}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-secondary capitalize">
                      {t.environment}
                    </td>
                    <td className="py-3 px-4">
                      {t.verified ? (
                        <span className="inline-flex items-center gap-1.5 text-status-verified-fg text-xs font-medium">
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Verified ({t.verification_method || "DNS"})
                        </span>
                      ) : (
                        <span className="text-status-medium-fg text-xs font-medium">
                          Pending verification
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-secondary">
                      {t.verified ? "Public + Deep Audit" : "Public only"}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/dashboard/projects/${t.project_id}/targets`}
                        className="min-h-11 sm:min-h-8 inline-flex items-center text-xs text-accent hover:underline font-medium"
                      >
                        {t.verified ? "Inspect / Scope →" : "Verify ownership →"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
