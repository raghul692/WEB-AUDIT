"use client";

import React, { Suspense, useCallback, useEffect, useId, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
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
import { Skeleton, WorkbenchSplitSkeleton } from "@/components/ui/skeleton";

const TargetCombobox = dynamic(
  () =>
    import("@/features/scans/components/target-combobox").then(
      (mod) => mod.TargetCombobox
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-10 w-full rounded-[6px]" />,
  }
);

interface TargetOption {
  id: string;
  project_id: string;
  domain: string;
  url: string;
  verified: boolean;
}

interface AuthMeCapabilities {
  scan_deep_enabled?: boolean;
}

function deriveHostPreview(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "Not entered";
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProto).host || trimmed;
  } catch {
    return trimmed;
  }
}

function isUrlFormatPlausible(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return quickUrlSchema.safeParse({ url: trimmed }).success;
}

function ScanSetupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isProvided } = useAuthUser();
  const quickUrlParam = searchParams.get("quick_url") || "";
  const targetIdParam = searchParams.get("target_id") || "";

  const urlInputId = useId();
  const urlErrorId = useId();
  const maxPagesLabelId = useId();
  const rateLabelId = useId();
  const authorizedCheckboxId = useId();

  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [targetsError, setTargetsError] = useState("");
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [scanDeepEnabled, setScanDeepEnabled] = useState(false);

  const [targetId, setTargetId] = useState(targetIdParam);
  const [customUrl, setCustomUrl] = useState(quickUrlParam);
  const [urlTouched, setUrlTouched] = useState(false);
  const [useCustomMode, setUseCustomMode] = useState(!targetIdParam);

  const [profileId, setProfileId] = useState<string>("public-standard");
  const [crawlExpanded, setCrawlExpanded] = useState(false);
  const [maxPages, setMaxPages] = useState<string>("25");
  const [excludedPaths, setExcludedPaths] = useState("/admin/*, /logout");
  const [rateLimit, setRateLimit] = useState("25");
  const [authorized, setAuthorized] = useState(false);
  const [urlApiError, setUrlApiError] = useState("");
  const [error, setError] = useState("");
  const [launching, setLaunching] = useState(false);

  const loadWorkspaceContext = useCallback(async () => {
    setLoadingTargets(true);
    setTargetsError("");
    const [targetsRes, meRes] = await Promise.allSettled([
      apiJson<unknown>("/api/v1/targets"),
      isProvided
        ? Promise.resolve<AuthMeCapabilities>({ scan_deep_enabled: Boolean(user?.scan_deep_enabled) })
        : apiJson<AuthMeCapabilities>("/api/v1/auth/me"),
    ]);

    if (meRes.status === "fulfilled") {
      setScanDeepEnabled(Boolean(meRes.value?.scan_deep_enabled));
    } else {
      setScanDeepEnabled(false);
    }

    if (targetsRes.status === "fulfilled") {
      try {
        const items = normalizeList<TargetOption>(targetsRes.value);
        setTargets(items);
        if (targetIdParam && items.some((t) => t.id === targetIdParam)) {
          setTargetId(targetIdParam);
          setUseCustomMode(false);
        } else if (items.length > 0) {
          setTargetId((prev) => prev || items[0].id);
        }
      } catch (err) {
        setTargetsError(err instanceof Error ? err.message : "Failed to parse saved targets.");
      }
    } else {
      const reason = targetsRes.reason;
      setTargetsError(reason instanceof Error ? reason.message : "Failed to load saved targets.");
    }

    setLoadingTargets(false);
  }, [isProvided, targetIdParam, user?.scan_deep_enabled]);

  useEffect(() => {
    void loadWorkspaceContext();
  }, [loadWorkspaceContext]);

  const selectedTarget = useCustomMode ? undefined : targets.find((t) => t.id === targetId);
  const selectedProfile = getProfileManifest(profileId);
  const mode = selectedProfile.mode;
  const parsedMaxPages = Number.parseInt(maxPages, 10) || 25;
  const activeExclusions = parseExclusionList(excludedPaths);

  const inlineUrlFormatError = useMemo(() => {
    if (!useCustomMode || !urlTouched || !customUrl.trim()) return "";
    const parsed = quickUrlSchema.safeParse({ url: customUrl });
    return parsed.success ? "" : parsed.error.errors[0]?.message || "Enter a valid website URL.";
  }, [customUrl, urlTouched, useCustomMode]);

  const displayedUrlError = urlApiError || inlineUrlFormatError;
  const hasExplicitProtocol = /^https?:\/\//i.test(customUrl.trim());
  const targetReady = useCustomMode
    ? isUrlFormatPlausible(customUrl)
    : Boolean(selectedTarget);

  const canSubmit = authorized && targetReady && !launching;

  async function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setUrlApiError("");

    if (!authorized) {
      setError("Confirm responsible-use authorization before starting.");
      return;
    }

    setLaunching(true);
    try {
      if (useCustomMode || !selectedTarget) {
        const parsed = quickUrlSchema.safeParse({ url: customUrl });
        if (!parsed.success) {
          const msg =
            parsed.error.errors[0]?.message || "Enter a valid public website URL (e.g. https://example.com).";
          setUrlTouched(true);
          setUrlApiError(msg);
          return;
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

      if (mode === "deep" && !scanDeepEnabled) {
        throw new Error("Deep Authorized Audit is disabled in this instance.");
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
      const message = err instanceof Error ? err.message : "Scan launch failed.";
      if (useCustomMode) {
        setUrlApiError(message);
      } else {
        setError(message);
      }
    } finally {
      setLaunching(false);
    }
  }

  return (
    <form onSubmit={handleLaunch} className="max-w-[960px] mx-auto space-y-6">
      {/* Compact Header */}
      <header className="space-y-2.5 pb-4 border-b border-subtle">
        <Link
          href="/dashboard/scans"
          className="inline-flex items-center gap-1.5 min-h-[28px] text-xs font-medium text-ink-muted hover:text-ink-primary transition-colors duration-quick"
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Scan history</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-2xl sm:text-[26px] leading-[1.18] font-semibold text-ink-primary tracking-[-0.025em]">
            New scan
          </h1>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] font-medium text-ink-secondary">
            <ShieldCheck className="w-3 h-3 text-status-verified-fg" aria-hidden="true" />
            <span>SSRF-protected · Passive only</span>
          </span>
        </div>

        <p className="text-[13.5px] text-ink-secondary max-w-[66ch] leading-relaxed">
          Point the scanner at a public URL or saved domain, pick an inspection depth, and launch a bounded run.
        </p>
      </header>

      {targetsError && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-status-critical-fg"
          role="alert"
        >
          <span>{targetsError}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadWorkspaceContext()}
          >
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Main Configuration Column */}
        <div className="lg:col-span-8 space-y-7">
          {/* Primary Target Entry */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-ink-primary">Target</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Enter any public origin or pick a saved project target.
                </p>
              </div>

              <div
                role="group"
                aria-label="Target source mode"
                className="inline-flex p-0.5 rounded-control bg-code border border-subtle"
              >
                <button
                  type="button"
                  aria-pressed={useCustomMode}
                  onClick={() => {
                    setUseCustomMode(true);
                    setError("");
                  }}
                  className={`min-h-[30px] px-2.5 rounded-tag text-xs font-medium transition-colors duration-quick ${
                    useCustomMode
                      ? "bg-elevated text-ink-primary"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  Enter URL
                </button>
                <button
                  type="button"
                  aria-pressed={!useCustomMode}
                  onClick={() => {
                    setUseCustomMode(false);
                    setUrlApiError("");
                    setError("");
                    if (!targetId && targets[0]) setTargetId(targets[0].id);
                  }}
                  className={`min-h-[30px] px-2.5 rounded-tag text-xs font-medium transition-colors duration-quick inline-flex items-center gap-1.5 ${
                    !useCustomMode
                      ? "bg-elevated text-ink-primary"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  <span>Saved targets</span>
                  {targets.length > 0 && (
                    <span className="font-mono text-[10.5px] text-ink-muted tabular-nums">
                      {targets.length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {useCustomMode ? (
              <div className="space-y-2">
                <label htmlFor={urlInputId} className="sr-only">
                  Website URL
                </label>
                <div
                  className={`flex items-center rounded-control border bg-code transition-colors duration-quick ${
                    displayedUrlError
                      ? "border-status-critical-fg focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-status-critical-fg"
                      : "border-strong hover:border-ink-muted focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus"
                  }`}
                >
                  {!hasExplicitProtocol && (
                    <span className="pl-3 pr-2 py-1.5 font-mono text-[12.5px] text-ink-muted border-r border-subtle select-none shrink-0">
                      https://
                    </span>
                  )}
                  <input
                    id={urlInputId}
                    name="url"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    placeholder="example.com"
                    value={customUrl}
                    aria-invalid={displayedUrlError ? true : undefined}
                    aria-describedby={displayedUrlError ? urlErrorId : undefined}
                    onChange={(e) => {
                      setCustomUrl(e.target.value);
                      if (urlApiError) setUrlApiError("");
                      if (error) setError("");
                    }}
                    onBlur={() => setUrlTouched(true)}
                    className="w-full h-10 min-h-[44px] sm:min-h-[40px] bg-transparent px-3 font-mono text-[16px] md:text-[13.5px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
                  />
                  <span className="pr-3 shrink-0 hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>Public scan</span>
                  </span>
                </div>

                {displayedUrlError ? (
                  <p
                    id={urlErrorId}
                    role="alert"
                    className="text-xs text-status-critical-fg flex items-start gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{displayedUrlError}</span>
                  </p>
                ) : (
                  <p className="text-[11.5px] text-ink-muted">
                    Same-origin public routes only. Private IPs, loopback, and link-local metadata endpoints are blocked.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <TargetCombobox
                    targets={targets}
                    selectedId={targetId}
                    loading={loadingTargets}
                    onSelect={(nextId) => {
                      setTargetId(nextId);
                      setError("");
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void loadWorkspaceContext()}
                    disabled={loadingTargets}
                    title="Refresh saved targets"
                    aria-label="Refresh saved targets"
                    className="h-10 w-10 min-h-[44px] sm:min-h-[40px] min-w-[44px] sm:min-w-[40px] rounded-control border border-subtle bg-sheet hover:bg-interactive text-ink-muted hover:text-ink-primary inline-flex items-center justify-center shrink-0 transition-colors duration-quick disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingTargets ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {selectedTarget ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="font-mono truncate">{selectedTarget.url}</span>
                    {selectedTarget.verified ? (
                      <span className="text-status-verified-fg font-medium">
                        Ownership verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2">
                        <span>Public scan mode</span>
                        <Link href="/dashboard/targets" className="text-accent hover:underline">
                          Manage targets →
                        </Link>
                      </span>
                    )}
                  </div>
                ) : (
                  !loadingTargets && (
                    <p className="text-xs text-ink-muted">
                      No saved targets in this workspace.{" "}
                      <button
                        type="button"
                        onClick={() => setUseCustomMode(true)}
                        className="text-accent hover:underline font-medium"
                      >
                        Enter a URL directly
                      </button>{" "}
                      or{" "}
                      <Link href="/dashboard/targets" className="text-accent hover:underline font-medium">
                        add a target
                      </Link>
                      .
                    </p>
                  )
                )}
              </div>
            )}
          </section>

          {/* Inspection Profile */}
          <section className="pt-6 border-t border-subtle space-y-3">
            <div>
              <h2 className="text-[14px] font-semibold text-ink-primary">Inspection profile</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Choose the passive engine scope for this run.
              </p>
            </div>

            <ScanProfileSelector
              selectedProfileId={profileId}
              onSelect={setProfileId}
              targetVerified={Boolean(selectedTarget?.verified)}
              deepEnabled={scanDeepEnabled}
            />
          </section>

          {/* Collapsible Crawl & Scope Controls */}
          <section className="pt-6 border-t border-subtle space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-inner bg-sheet border border-subtle px-4 py-3">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[13px] font-medium text-ink-primary">Crawl &amp; scope controls</div>
                <div className="font-mono text-[11.5px] text-ink-muted truncate tabular-nums">
                  {parsedMaxPages} pages
                  {!useCustomMode && ` · ${rateLimit} req/s`}
                  {!useCustomMode &&
                    ` · Exclusions: ${activeExclusions.length > 0 ? activeExclusions.join(", ") : "none"}`}
                </div>
              </div>

              <button
                type="button"
                aria-expanded={crawlExpanded}
                onClick={() => setCrawlExpanded((prev) => !prev)}
                className="min-h-[36px] px-2.5 rounded-control text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-interactive inline-flex items-center gap-1.5 transition-colors duration-quick shrink-0"
              >
                <span>{crawlExpanded ? "Hide" : "Customize"}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-quick ${
                    crawlExpanded ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {crawlExpanded && (
              <div className="space-y-5 pl-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <span id={maxPagesLabelId} className="block text-[12.5px] font-medium text-ink-secondary">
                      Max pages
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby={maxPagesLabelId}
                      className="inline-flex w-full rounded-control bg-code border border-subtle p-0.5 gap-0.5"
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
                            className={`flex-1 min-h-[36px] px-2 rounded-tag text-xs font-mono font-medium tabular-nums transition-colors duration-quick ${
                              active
                                ? "bg-elevated text-ink-primary border border-action/60"
                                : "text-ink-muted hover:text-ink-primary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span id={rateLabelId} className="block text-[12.5px] font-medium text-ink-secondary">
                      Rate limit
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby={rateLabelId}
                      className="inline-flex w-full rounded-control bg-code border border-subtle p-0.5 gap-0.5"
                    >
                      {RATE_LIMIT_OPTIONS.map((opt) => {
                        const active = rateLimit === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={useCustomMode}
                            onClick={() => setRateLimit(opt.value)}
                            className={`flex-1 min-h-[36px] px-2 rounded-tag text-xs font-mono font-medium tabular-nums transition-colors duration-quick disabled:opacity-45 disabled:cursor-not-allowed ${
                              active
                                ? "bg-elevated text-ink-primary border border-action/60"
                                : "text-ink-muted hover:text-ink-primary"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {useCustomMode ? (
                  <p className="text-[11.5px] text-ink-muted">
                    Rate-limit pacing and custom route exclusions apply when scanning a saved target.
                  </p>
                ) : (
                  <ExclusionChipsInput value={excludedPaths} onChange={setExcludedPaths} />
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Unboxed Sticky Launch Rail */}
        <aside className="lg:col-span-4 lg:sticky lg:top-16 lg:border-l lg:border-subtle lg:pl-7 space-y-5">
          <dl className="divide-y divide-subtle text-xs">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Target host</dt>
              <dd className="font-mono text-ink-primary truncate max-w-[190px]">
                {useCustomMode ? deriveHostPreview(customUrl) : selectedTarget?.domain || "Not selected"}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Profile</dt>
              <dd className="text-ink-primary font-medium text-right">{selectedProfile.name}</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-ink-muted">Bounds</dt>
              <dd className="font-mono text-ink-secondary tabular-nums">
                {parsedMaxPages} pages{!useCustomMode ? ` · ${rateLimit} req/s` : ""} · 15m cap
              </dd>
            </div>
          </dl>

          <div className="flex items-start gap-2.5 pt-1">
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

          {error && (
            <div
              role="alert"
              className="rounded-control bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg flex items-start gap-2"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2 pt-1">
            <Button type="submit" loading={launching} disabled={!canSubmit} className="w-full h-10">
              <span>Start scan</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Button>
            <Link
              href="/dashboard"
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control text-xs font-medium text-ink-muted hover:text-ink-primary hover:bg-interactive inline-flex items-center justify-center transition-colors duration-quick"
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
    <Suspense fallback={<WorkbenchSplitSkeleton />}>
      <ScanSetupContent />
    </Suspense>
  );
}
