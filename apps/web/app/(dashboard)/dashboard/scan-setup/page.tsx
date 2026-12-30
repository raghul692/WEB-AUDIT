"use client";

import React, { Suspense, useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Globe, Lock, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { quickUrlSchema } from "@/lib/validators";
import {
  MAX_PAGES_OPTIONS,
  RATE_LIMIT_OPTIONS,
  getProfileManifest,
  parseExclusionList,
} from "@/features/scans/scan-profile-manifest";
import { ScanProfileSelector } from "@/features/scans/components/scan-profile-selector";
import { ExclusionChipsInput } from "@/features/scans/components/exclusion-chips-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { WorkbenchSplitSkeleton } from "@/components/ui/skeleton";

interface TargetOption {
  id: string;
  project_id: string;
  domain: string;
  url: string;
  verified: boolean;
}

function StepBadge({ step }: { readonly step: string }) {
  return (
    <span className="inline-flex items-center justify-center w-6 h-6 rounded-tag bg-code border border-subtle font-mono text-[11px] font-medium text-ink-muted shrink-0 tabular-nums">
      {step}
    </span>
  );
}

function ScanSetupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const quickUrlParam = searchParams.get("quick_url") || "";
  const targetIdParam = searchParams.get("target_id") || "";

  const targetSelectId = useId();
  const maxPagesLabelId = useId();
  const rateLabelId = useId();
  const authorizedCheckboxId = useId();

  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [targetsError, setTargetsError] = useState("");
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [targetId, setTargetId] = useState(targetIdParam);
  const [customUrl, setCustomUrl] = useState(quickUrlParam);
  const [useCustomMode, setUseCustomMode] = useState(Boolean(quickUrlParam && !targetIdParam));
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
        setUseCustomMode(false);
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

  const selectedTarget = useCustomMode ? undefined : targets.find((t) => t.id === targetId);
  const selectedProfile = getProfileManifest(profileId);
  const mode = selectedProfile.mode;
  const parsedMaxPages = Number.parseInt(maxPages, 10) || 25;
  const activeExclusions = parseExclusionList(excludedPaths);

  async function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    if (!authorized) {
      setError("Confirm responsible-use authorization before dispatching.");
      return;
    }
    setError("");
    setLaunching(true);
    try {
      if (useCustomMode || !selectedTarget) {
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
          exclude_paths: activeExclusions,
          rate_limit_rps: Number.parseInt(rateLimit, 10) || 25,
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
      <PageHeader
        backHref="/dashboard/scans"
        backLabel="Scan history"
        title="New scan"
        subtitle="Configure target origin, engine profile, bounded crawl limits, and explicit operator authorization."
        badge="SSRF-isolated"
        refreshing={loadingTargets}
        onRefresh={() => void loadTargets()}
      />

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
        {/* Left Unified Workbench Sheet */}
        <div className="lg:col-span-7 xl:col-span-8 rounded-outer panel-machined border border-subtle divide-y divide-subtle">
          {/* 01. Target Origin */}
          <section className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <StepBadge step="01" />
                <div>
                  <h2 className="text-[15px] font-semibold text-ink-primary">Target origin</h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Choose a registered project domain or test an ad-hoc public URL.
                  </p>
                </div>
              </div>

              {targets.length > 0 && (
                <div
                  role="group"
                  aria-label="Target source mode"
                  className="inline-flex p-0.5 rounded-control bg-code border border-subtle"
                >
                  <button
                    type="button"
                    aria-pressed={!useCustomMode}
                    onClick={() => {
                      setUseCustomMode(false);
                      if (!targetId && targets[0]) setTargetId(targets[0].id);
                    }}
                    className={`min-h-[30px] px-2.5 rounded-tag text-xs font-medium transition-colors duration-quick ${
                      !useCustomMode
                        ? "bg-elevated text-ink-primary"
                        : "text-ink-muted hover:text-ink-primary"
                    }`}
                  >
                    Registered
                  </button>
                  <button
                    type="button"
                    aria-pressed={useCustomMode}
                    onClick={() => setUseCustomMode(true)}
                    className={`min-h-[30px] px-2.5 rounded-tag text-xs font-medium transition-colors duration-quick ${
                      useCustomMode
                        ? "bg-elevated text-ink-primary"
                        : "text-ink-muted hover:text-ink-primary"
                    }`}
                  >
                    Public URL
                  </button>
                </div>
              )}
            </div>

            {!useCustomMode && targets.length > 0 ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor={targetSelectId}
                    className="block text-[13px] font-medium text-ink-secondary"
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
                    className="w-full h-10 min-h-[44px] sm:min-h-[40px] px-3 rounded-control bg-code border border-strong text-sm text-ink-primary font-mono focus:border-focus focus:outline-none"
                  >
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.domain} ({t.verified ? "Verified · Deep ready" : "Unverified · Public only"})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTarget && (
                  <div className="rounded-inner bg-rail border border-subtle px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                      <span className="font-mono text-ink-primary truncate">{selectedTarget.url}</span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {selectedTarget.verified ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-tag bg-status-verified-bg border border-status-verified-border text-status-verified-fg font-medium">
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          Verified origin
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-tag bg-status-medium-bg border border-status-medium-border text-status-medium-fg font-medium">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Public only
                          </span>
                          <Link
                            href="/dashboard/targets"
                            className="text-accent hover:underline font-medium"
                          >
                            Verify domain →
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {loadingTargets && targets.length === 0 && (
                  <p className="text-xs text-ink-muted">Loading registered targets…</p>
                )}
                <Input
                  id="scan-setup-custom-url"
                  name="url"
                  label="Public website URL"
                  type="text"
                  placeholder="https://example.com"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  className="font-mono"
                  hint="Bounded non-destructive public checks only. Private IPs and localhost are blocked."
                />
              </div>
            )}
          </section>

          {/* 02. Inspection Profile */}
          <section className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <StepBadge step="02" />
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">Scan profile</h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Select inspection depth and preview which engines dispatch in this run.
                </p>
              </div>
            </div>

            <ScanProfileSelector
              selectedProfileId={profileId}
              onSelect={setProfileId}
              targetVerified={Boolean(selectedTarget?.verified)}
            />
          </section>

          {/* 03. Crawl Budget & Scope Guard */}
          <section className="p-5 sm:p-6 space-y-5">
            <div className="flex items-start gap-3">
              <StepBadge step="03" />
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">
                  Crawl budget &amp; scope guard
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Bound same-origin page volume, request pacing, and excluded routes.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2">
                <span id={maxPagesLabelId} className="block text-[13px] font-medium text-ink-secondary">
                  Max pages
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby={maxPagesLabelId}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
                >
                  {MAX_PAGES_OPTIONS.map((opt) => {
                    const active = maxPages === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setMaxPages(opt.value)}
                        className={`px-2.5 py-2 min-h-[44px] sm:min-h-[40px] rounded-control border text-left transition-colors duration-quick ${
                          active
                            ? "bg-elevated border-action text-ink-primary"
                            : "bg-code border-subtle text-ink-secondary hover:border-strong hover:text-ink-primary"
                        }`}
                      >
                        <div className="text-xs font-semibold tabular-nums">{opt.label}</div>
                        <div className="text-[10.5px] text-ink-muted">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedTarget && (
                <div className="space-y-2">
                  <span id={rateLabelId} className="block text-[13px] font-medium text-ink-secondary">
                    Request rate limit
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby={rateLabelId}
                    className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-1.5"
                  >
                    {RATE_LIMIT_OPTIONS.map((opt) => {
                      const active = rateLimit === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setRateLimit(opt.value)}
                          className={`px-2.5 py-2 min-h-[44px] sm:min-h-[40px] rounded-control border text-left transition-colors duration-quick ${
                            active
                              ? "bg-elevated border-action text-ink-primary"
                              : "bg-code border-subtle text-ink-secondary hover:border-strong hover:text-ink-primary"
                          }`}
                        >
                          <div className="text-xs font-semibold tabular-nums">{opt.label}</div>
                          <div className="text-[10.5px] text-ink-muted">{opt.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {selectedTarget && (
              <ExclusionChipsInput value={excludedPaths} onChange={setExcludedPaths} />
            )}
          </section>
        </div>

        {/* Right Sticky Preflight Manifest & Authorization Rail */}
        <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-16 rounded-outer panel-machined border border-strong overflow-hidden">
          <div className="px-5 py-4 bg-rail border-b border-subtle flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-mono text-ink-muted">
                Preflight manifest
              </span>
              <h2 className="text-[15px] font-semibold text-ink-primary mt-0.5">
                Ready to inspect
              </h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded-tag border text-[11px] font-medium ${
                authorized
                  ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                  : "bg-code border-subtle text-ink-muted"
              }`}
            >
              {authorized ? "Authorized" : "Locked"}
            </span>
          </div>

          <div className="p-5 space-y-5">
            <dl className="divide-y divide-subtle text-xs">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Target</dt>
                <dd className="font-mono text-ink-primary truncate max-w-[210px]">
                  {selectedTarget?.domain || customUrl.trim() || "Not selected"}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Profile</dt>
                <dd className="text-ink-primary font-medium text-right">
                  {selectedProfile.name}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Ceiling</dt>
                <dd className="text-ink-primary tabular-nums">
                  {parsedMaxPages} pages{selectedTarget ? ` · ${rateLimit} req/s` : ""}
                </dd>
              </div>
              {selectedTarget && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-ink-muted">Exclusions</dt>
                  <dd className="font-mono text-ink-secondary tabular-nums">
                    {activeExclusions.length} active
                  </dd>
                </div>
              )}
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Safety cap</dt>
                <dd className="text-ink-secondary tabular-nums">15 min hard timeout</dd>
              </div>
            </dl>

            <div className="rounded-inner bg-rail border border-subtle px-3.5 py-2.5 space-y-1.5 text-[11.5px] text-ink-secondary">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
                <span>Private-network &amp; SSRF egress block armed</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-status-verified-fg shrink-0" aria-hidden="true" />
                <span>Same-origin boundary locked before dispatch</span>
              </div>
            </div>

            <div
              className={`rounded-inner border p-3.5 transition-colors duration-quick ${
                authorized
                  ? "bg-status-verified-bg/40 border-status-verified-border"
                  : "bg-code border-strong"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  id={authorizedCheckboxId}
                  type="checkbox"
                  checked={authorized}
                  onChange={(e) => {
                    setAuthorized(e.target.checked);
                    if (e.target.checked) setError("");
                  }}
                  className="mt-0.5 shrink-0"
                />
                <label
                  htmlFor={authorizedCheckboxId}
                  className="text-xs text-ink-secondary cursor-pointer leading-relaxed"
                >
                  I confirm this target is authorized for bounded, non-destructive security and quality inspection.
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <Button
                type="submit"
                loading={launching}
                disabled={!authorized}
                className="w-full h-10"
              >
                <span>Launch Audit Scan</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Button>
              {!authorized && (
                <p className="text-[11.5px] text-ink-muted text-center">
                  Confirm operator authorization above to enable launch
                </p>
              )}
              <Link
                href="/dashboard"
                className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control border border-subtle text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center justify-center transition-colors duration-quick"
              >
                Cancel
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}

export default function ScanSetupPage() {
  return (
    <Suspense fallback={<WorkbenchSplitSkeleton />}>
      <ScanSetupContent />
    </Suspense>
  );
}
