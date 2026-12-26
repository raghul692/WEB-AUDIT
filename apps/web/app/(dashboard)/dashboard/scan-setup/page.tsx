"use client";

import React, { Suspense, useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Check, Lock, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { quickUrlSchema } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface TargetOption {
  id: string;
  project_id: string;
  domain: string;
  url: string;
  verified: boolean;
}

const PROFILES = [
  {
    id: "public-standard",
    mode: "public" as const,
    name: "Standard Public",
    meta: "All bounded public engines · ~3 min",
  },
  {
    id: "passive-headers",
    mode: "public" as const,
    name: "Passive Headers & TLS",
    meta: "TLS, CSP, HSTS & cookies · ~45 sec",
  },
  {
    id: "deep-authorized",
    mode: "deep" as const,
    name: "Deep Authorized Audit",
    meta: "Verified domain + SAST/RLS/API · ~8 min",
  },
] as const;

const MAX_PAGES_OPTIONS = [
  { value: "10", label: "10 pages (Fast spot-check)" },
  { value: "25", label: "25 pages (Recommended default)" },
  { value: "50", label: "50 pages (Extended crawl)" },
  { value: "100", label: "100 pages (Maximum bounded)" },
] as const;

function renderProfileIcon(
  profMode: "public" | "deep",
  selected: boolean,
  targetVerified: boolean
) {
  if (profMode === "deep") {
    if (targetVerified) {
      return (
        <ShieldCheck
          className="w-4 h-4 text-status-verified-fg shrink-0"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      );
    }
    return (
      <Lock
        className="w-4 h-4 text-status-medium-fg shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    );
  }
  if (selected) {
    return (
      <Check className="w-4 h-4 text-accent shrink-0" strokeWidth={2} aria-hidden="true" />
    );
  }
  return null;
}

function ScanSetupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const quickUrlParam = searchParams.get("quick_url") || "";
  const targetIdParam = searchParams.get("target_id") || "";

  const targetSelectId = useId();
  const maxPagesSelectId = useId();
  const rateSelectId = useId();
  const authorizedCheckboxId = useId();

  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [targetsError, setTargetsError] = useState("");
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [targetId, setTargetId] = useState(targetIdParam);
  const [customUrl, setCustomUrl] = useState(quickUrlParam);
  const [profileId, setProfileId] = useState<string>("public-standard");
  const [maxPages, setMaxPages] = useState<string>("25");
  const [excludedPaths, setExcludedPaths] = useState("/admin/*, /logout");
  const [rateLimit, setRateLimit] = useState("25");
  const [authorized, setAuthorized] = useState(false);
  const [error, setError] = useState("");
  const [launching, setLaunching] = useState(false);

  const loadTargets = useCallback(async () => {
    setLoadingTargets(true);
    setTargetsError("");
    try {
      const res = await apiJson<unknown>("/api/v1/targets");
      const items = normalizeList<TargetOption>(res);
      setTargets(items);
      if (targetIdParam && items.some((t) => t.id === targetIdParam)) {
        setTargetId(targetIdParam);
      } else if (items.length > 0 && !quickUrlParam) {
        setTargetId((prev) => prev || items[0].id);
      }
    } catch (err) {
      setTargetsError(err instanceof Error ? err.message : "Failed to load registered targets.");
    } finally {
      setLoadingTargets(false);
    }
  }, [quickUrlParam, targetIdParam]);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  const selectedTarget = targets.find((t) => t.id === targetId);
  const selectedProfile = PROFILES.find((p) => p.id === profileId) || PROFILES[0];
  const mode = selectedProfile.mode;
  const useCustomQuickUrl = Boolean(customUrl.trim()) && !selectedTarget;
  const parsedMaxPages = Number.parseInt(maxPages, 10) || 25;

  async function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    if (!authorized) {
      setError("Confirm responsible-use authorization before dispatching.");
      return;
    }
    setError("");
    setLaunching(true);
    try {
      if (useCustomQuickUrl || !selectedTarget) {
        const parsed = quickUrlSchema.safeParse({ url: customUrl });
        if (!parsed.success) {
          throw new Error(
            parsed.error.errors[0]?.message || "Select a target or enter a valid website URL."
          );
        }
        const scan = await apiJson<{ scan_id: string }>("/api/v1/scans/quick-start", {
          method: "POST",
          headers: { "Idempotency-Key": `setup-quick-${Date.now()}` },
          body: JSON.stringify({
            url: parsed.data.url,
            mode,
            max_pages: parsedMaxPages,
            confirmation: { authorized: true },
          }),
        });
        router.push(`/dashboard/scan/${scan.scan_id}`);
        return;
      }

      if (mode === "deep" && !selectedTarget.verified) {
        throw new Error(
          `Deep Audit requires DNS TXT or HTTP verification for ${selectedTarget.domain}. Verify ownership or choose Standard Public.`
        );
      }

      const scan = await apiJson<{ id: string }>(`/api/v1/targets/${selectedTarget.id}/scans`, {
        method: "POST",
        headers: { "Idempotency-Key": `setup-${selectedTarget.id}-${Date.now()}` },
        body: JSON.stringify({
          project_id: selectedTarget.project_id,
          target_id: selectedTarget.id,
          mode,
          profile_name: profileId,
          max_pages: parsedMaxPages,
          exclude_paths: excludedPaths
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean),
          rate_limit_rps: Number.parseInt(rateLimit, 10) || 10,
          confirmation: {
            authorized: true,
            attestation: "Authorized operator attestation via guided scan setup",
          },
        }),
      });
      router.push(`/dashboard/scan/${scan.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan launch failed.");
    } finally {
      setLaunching(false);
    }
  }

  return (
    <form onSubmit={handleLaunch} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-subtle">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">New scan</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Configure target, scan profile, bounded page budget, and authorization before launch.
          </p>
        </div>
        <Link
          href="/dashboard/scans"
          className="text-sm text-ink-secondary hover:text-ink-primary min-h-11 sm:min-h-[24px] inline-flex items-center"
        >
          ← Scan History
        </Link>
      </div>

      {targetsError && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{targetsError}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadTargets()}>
            Retry
          </Button>
        </div>
      )}

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* 1. Target Domain */}
          <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">1. Target domain</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Select a registered project target or enter a public website URL.
              </p>
            </div>

            {targets.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor={targetSelectId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Registered project target
                </label>
                <select
                  id={targetSelectId}
                  value={targetId}
                  onChange={(e) => {
                    setTargetId(e.target.value);
                    if (e.target.value) setCustomUrl("");
                  }}
                  className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-sm text-ink-primary font-mono focus:border-focus"
                >
                  <option value="">— Enter a custom public URL below —</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.domain} ({t.verified ? "Verified · Deep ready" : "Unverified · Public only"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {loadingTargets && targets.length === 0 && (
              <p className="text-xs text-ink-muted">Loading registered targets…</p>
            )}

            {!targetId && (
              <Input
                id="scan-setup-custom-url"
                name="url"
                label="Public website URL"
                type="text"
                placeholder="https://example.com"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                className="font-mono"
              />
            )}
          </section>

          {/* 2. Scan Profile */}
          <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">2. Scan profile</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Select the inspection depth and engine coverage for this run.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PROFILES.map((prof) => {
                const selected = profileId === prof.id;
                const targetVerified = Boolean(selectedTarget?.verified);
                const deepLocked = prof.mode === "deep" && !targetVerified;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setProfileId(prof.id)}
                    className={`text-left p-3.5 min-h-11 rounded-inner border transition-colors duration-quick flex flex-col justify-between gap-2 ${
                      selected
                        ? "bg-interactive border-focus"
                        : "bg-elevated border-subtle hover:border-strong"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-ink-primary">{prof.name}</span>
                      {renderProfileIcon(prof.mode, selected, targetVerified)}
                    </div>
                    <div className="text-xs text-ink-secondary">{prof.meta}</div>
                    {prof.mode === "deep" && (
                      <div
                        className={`text-xs font-medium ${
                          deepLocked ? "text-status-medium-fg" : "text-status-verified-fg"
                        }`}
                      >
                        {deepLocked ? "Requires domain verification" : "Unlocked for verified domain"}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Crawl Budget & Scope Guard */}
          <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">3. Crawl budget &amp; scope guard</h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Bound the maximum same-origin pages crawled and request pacing for this run.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={maxPagesSelectId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Max pages
                </label>
                <select
                  id={maxPagesSelectId}
                  value={maxPages}
                  onChange={(e) => setMaxPages(e.target.value)}
                  className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-sm text-ink-primary focus:border-focus"
                >
                  {MAX_PAGES_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedTarget && (
                <div className="space-y-1.5">
                  <label
                    htmlFor={rateSelectId}
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Request rate limit
                  </label>
                  <select
                    id={rateSelectId}
                    value={rateLimit}
                    onChange={(e) => setRateLimit(e.target.value)}
                    className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-sm text-ink-primary focus:border-focus"
                  >
                    <option value="15">15 requests / second (Conservative)</option>
                    <option value="25">25 requests / second (Default)</option>
                    <option value="50">50 requests / second (Burst · Verified only)</option>
                  </select>
                </div>
              )}
            </div>

            {selectedTarget && (
              <Input
                id="scan-setup-exclude-paths"
                name="exclude_paths"
                label="Excluded paths"
                value={excludedPaths}
                onChange={(e) => setExcludedPaths(e.target.value)}
                className="font-mono"
                hint="Comma-separated paths excluded from crawl scope (exclusions always win)."
              />
            )}
          </section>
        </div>

        {/* Right: Sticky Summary + Attestation + Primary Launch CTA */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 rounded-inner bg-elevated border border-strong p-5 space-y-4">
          <div>
            <span className="section-label">Run summary</span>
            <h2 className="text-base font-semibold text-ink-primary mt-1">Ready to inspect</h2>
          </div>

          <dl className="divide-y divide-subtle text-xs">
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Target</dt>
              <dd className="font-mono text-ink-primary truncate max-w-48">
                {selectedTarget?.domain || customUrl.trim() || "Not selected"}
              </dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Profile</dt>
              <dd className="text-ink-primary font-medium">{selectedProfile.name}</dd>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Max pages</dt>
              <dd className="text-ink-primary tabular-nums">{parsedMaxPages} pages</dd>
            </div>
            {selectedTarget && (
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-ink-muted">Rate limit</dt>
                <dd className="text-ink-primary tabular-nums">{rateLimit} req/s</dd>
              </div>
            )}
            <div className="py-2 flex items-center justify-between gap-2">
              <dt className="text-ink-muted">Safety bounds</dt>
              <dd className="text-ink-secondary text-right">
                {parsedMaxPages} pages · 15 min cap
              </dd>
            </div>
          </dl>

          <p className="text-xs text-ink-muted leading-relaxed">
            Immutable scope rules and private-network blocking lock automatically before worker dispatch.
          </p>

          <div className="flex items-start gap-2.5 pt-1">
            <input
              id={authorizedCheckboxId}
              type="checkbox"
              checked={authorized}
              onChange={(e) => {
                setAuthorized(e.target.checked);
                if (e.target.checked) setError("");
              }}
              className="mt-0.5 h-4 w-4 rounded-tag border border-strong bg-code accent-action shrink-0"
            />
            <label
              htmlFor={authorizedCheckboxId}
              className="text-xs text-ink-secondary cursor-pointer leading-relaxed"
            >
              I confirm this target is authorized for bounded, non-destructive security and quality inspection.
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <Button
              type="submit"
              loading={launching}
              disabled={!authorized}
              className="w-full"
            >
              <span>Launch Audit Scan</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Button>
            {!authorized && (
              <p className="text-xs text-ink-muted text-center">
                Check authorization above to enable launch
              </p>
            )}
            <Link
              href="/dashboard"
              className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control border border-subtle text-sm font-medium text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center justify-center transition-colors duration-quick"
            >
              Cancel
            </Link>
          </div>
        </aside>
      </div>
    </form>
  );
}

export default function ScanSetupPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-sm text-ink-muted">Loading guided scan setup…</div>}
    >
      <ScanSetupContent />
    </Suspense>
  );
}
