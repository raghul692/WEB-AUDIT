"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Globe, Search, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDnsMethod, normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DomainTopologyAsset } from "@/components/ui/instrument-assets";
import { MetricStrip } from "@/components/ui/metric-strip";
import { PageHeader } from "@/components/ui/page-header";
import { DirectorySkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";

interface TargetItem {
  id: string;
  project_id: string;
  domain: string;
  url: string;
  environment: string;
  verified: boolean;
  verification_method?: string;
}

type VerificationFilter = "all" | "verified" | "pending";

export default function GlobalTargetsPage() {
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [filter, setFilter] = useState<VerificationFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadTargets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const data = await apiJson<unknown>("/api/v1/targets?limit=50");
      setTargets(normalizeList<TargetItem>(data));
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load targets.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadTargets(false);
  }, [loadTargets]);

  const verifiedCount = targets.filter((t) => t.verified).length;
  const pendingCount = targets.length - verifiedCount;
  const prodCount = targets.filter((t) => t.environment === "production").length;

  const filtered = targets.filter((t) => {
    if (filter === "verified" && !t.verified) return false;
    if (filter === "pending" && t.verified) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.domain.toLowerCase().includes(q) ||
      t.url.toLowerCase().includes(q) ||
      t.environment.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return <DirectorySkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Targets & Domain Verification"
        subtitle="Exact-host ownership verification is required before running deep or authenticated scans."
        badge={`${targets.length} origins`}
        syncedAt={syncedAt}
        refreshing={refreshing}
        onRefresh={() => void loadTargets(true)}
        actions={
          <Link
            href="/dashboard/projects"
            className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
          >
            Manage via Projects →
          </Link>
        }
      />

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadTargets(false)}>
            Retry
          </Button>
        </div>
      )}

      <MetricStrip
        ariaLabel="Targets readiness telemetry"
        items={[
          { label: "Registered Origins", value: targets.length, hint: "Across workspace projects" },
          {
            label: "Verified Deep-Ready",
            value: verifiedCount,
            tone: "verified",
            progressPct: targets.length > 0 ? (verifiedCount / targets.length) * 100 : 0,
            hint: "DNS TXT or .well-known proven",
          },
          {
            label: "Pending Verification",
            value: pendingCount,
            tone: pendingCount > 0 ? "warning" : "neutral",
            hint: "Restricted to public mode",
          },
          {
            label: "Production Hosts",
            value: prodCount,
            tone: "accent",
            hint: "Bounded passive scan eligible",
          },
        ]}
      />

      <DomainTopologyAsset verifiedCount={verifiedCount} totalCount={targets.length} />

      <div className="rounded-inner glass-instrument border border-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          ariaLabel="Target verification filter"
          idPrefix="targets-filter"
          options={[
            { value: "all" as const, label: "All", badge: targets.length },
            { value: "verified" as const, label: "Verified", badge: verifiedCount },
            { value: "pending" as const, label: "Pending", badge: pendingCount },
          ]}
          value={filter}
          onChange={setFilter}
        />

        <div className="relative w-full sm:w-64">
          <Search
            className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.65}
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter domains or env..."
            aria-label="Filter targets"
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] pl-9 pr-3 rounded-control bg-code border border-strong text-[16px] md:text-sm text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
          />
        </div>
      </div>

      {targets.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No target origins registered"
          description="Register a website URL inside a project to verify DNS TXT or HTTPS ownership."
          action={
            <Link
              href="/dashboard/projects"
              className="h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover transition-colors duration-quick"
            >
              Open Projects
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No matching targets"
          description="Clear the current search or verification tab to view all registered origins."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setFilter("all");
                setSearch("");
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filtered.map((t) => (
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
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                      {formatDnsMethod(t.verification_method)} · Public + Deep
                    </span>
                  ) : (
                    <span className="text-status-medium-fg font-medium">
                      Pending verification · Public only
                    </span>
                  )}

                  <Link
                    href={`/dashboard/projects/${t.project_id}/targets`}
                    className="min-h-[44px] inline-flex items-center gap-1 text-xs text-accent hover:underline font-medium shrink-0"
                  >
                    <span>{t.verified ? "Inspect / Scope" : "Verify ownership"}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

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
                {filtered.map((t) => (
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
                          <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.65} aria-hidden="true" />
                          {formatDnsMethod(t.verification_method)}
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
                        className="min-h-[32px] inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                      >
                        <span>{t.verified ? "Inspect / Scope" : "Verify ownership"}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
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
