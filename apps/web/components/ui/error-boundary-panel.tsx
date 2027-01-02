"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyTextSafe } from "@/lib/clipboard";

export type BoundaryKind =
  | "401_auth"
  | "403_rbac"
  | "404_missing"
  | "409_conflict"
  | "410_expired"
  | "422_validation"
  | "429_rate_limit"
  | "500_fault"
  | "503_unavailable"
  | "timeout"
  | "offline";

export interface ErrorBoundaryPanelProps {
  readonly kind: BoundaryKind;
  readonly requestId?: string;
  readonly workspace?: string;
  readonly message?: string;
  readonly retryAfterSeconds?: number | null;
  readonly primaryHref?: string;
  readonly primaryLabel?: string;
  readonly hideReferenceCard?: boolean;
  readonly onRetry?: () => void;
}

interface BoundaryMeta {
  readonly statusLabel: string;
  readonly badge: string;
  readonly accentClass: string;
  readonly badgeClass: string;
  readonly title: string;
  readonly description: string;
  readonly primaryHref: string;
  readonly primaryLabel: string;
}

const BOUNDARY_META: Record<BoundaryKind, BoundaryMeta> = {
  "401_auth": {
    statusLabel: "HTTP 401",
    badge: "Authentication required",
    accentClass: "border-t-accent",
    badgeClass: "text-accent bg-accent-soft border-accent-border",
    title: "Your session expired",
    description:
      "Sign in again to continue. Any non-sensitive form draft fields from this session are preserved locally until you submit.",
    primaryHref: "/login",
    primaryLabel: "Sign in again",
  },
  "403_rbac": {
    statusLabel: "HTTP 403",
    badge: "Access restricted",
    accentClass: "border-t-status-medium-fg",
    badgeClass: "text-status-medium-fg bg-status-medium-bg border-status-medium-border",
    title: "Your role cannot perform this action",
    description:
      "Running scans, verifying domains, or changing scope rules requires Analyst, Admin, or Owner permissions in this workspace.",
    primaryHref: "/dashboard",
    primaryLabel: "Back to Overview",
  },
  "404_missing": {
    statusLabel: "HTTP 404",
    badge: "Not found",
    accentClass: "border-t-strong",
    badgeClass: "text-ink-secondary bg-elevated border-subtle",
    title: "We could not find that page or record",
    description:
      "The item may have been removed, the link may be outdated, or it is not accessible in this workspace.",
    primaryHref: "/dashboard/projects",
    primaryLabel: "Browse Projects",
  },
  "409_conflict": {
    statusLabel: "HTTP 409",
    badge: "Version or request conflict",
    accentClass: "border-t-status-medium-fg",
    badgeClass: "text-status-medium-fg bg-status-medium-bg border-status-medium-border",
    title: "This record changed while you were editing",
    description:
      "A duplicate idempotency key or newer record revision already exists. Refresh to load the latest state before retrying.",
    primaryHref: "/dashboard",
    primaryLabel: "Reload Overview",
  },
  "410_expired": {
    statusLabel: "HTTP 410",
    badge: "Artifact expired",
    accentClass: "border-t-strong",
    badgeClass: "text-ink-secondary bg-elevated border-subtle",
    title: "This evidence snapshot or share link is no longer available",
    description:
      "Retention policy expired this artifact or an operator revoked the guest link. Generate a fresh export if authorized.",
    primaryHref: "/dashboard/reports",
    primaryLabel: "Open Reports",
  },
  "422_validation": {
    statusLabel: "HTTP 422",
    badge: "Policy or input rejected",
    accentClass: "border-t-status-high-fg",
    badgeClass: "text-status-high-fg bg-status-high-bg border-status-high-border",
    title: "Target or request failed validation checks",
    description:
      "Verify the URL is public (not blocked by SSRF policy), scope ownership is confirmed, and required fields match expected formats.",
    primaryHref: "/dashboard/scan-setup",
    primaryLabel: "Review Scan Setup",
  },
  "429_rate_limit": {
    statusLabel: "HTTP 429",
    badge: "Rate limit reached",
    accentClass: "border-t-status-low-fg",
    badgeClass: "text-status-low-fg bg-status-low-bg border-status-low-border",
    title: "Scan dispatch paused temporarily",
    description:
      "Your workspace hit its active concurrency or request quota ceiling. Wait for the cooldown before retrying.",
    primaryHref: "/dashboard/scans",
    primaryLabel: "View Scans Queue",
  },
  "500_fault": {
    statusLabel: "HTTP 500",
    badge: "Something went wrong",
    accentClass: "border-t-status-critical-fg",
    badgeClass: "text-status-critical-fg bg-status-critical-bg border-status-critical-border",
    title: "This view ran into an unexpected problem",
    description:
      "Please try reloading this view. If the issue persists, share the reference ID below with your workspace administrator or support.",
    primaryHref: "/dashboard",
    primaryLabel: "Return to Overview",
  },
  "503_unavailable": {
    statusLabel: "HTTP 503",
    badge: "Service unavailable",
    accentClass: "border-t-status-high-fg",
    badgeClass: "text-status-high-fg bg-status-high-bg border-status-high-border",
    title: "Target or audit service is temporarily unavailable",
    description:
      "The upstream service or target host returned a temporary outage. Queued work retries safely without losing saved configuration.",
    primaryHref: "/dashboard/scans",
    primaryLabel: "Check Scans Queue",
  },
  timeout: {
    statusLabel: "TIMEOUT",
    badge: "Response timed out",
    accentClass: "border-t-status-high-fg",
    badgeClass: "text-status-high-fg bg-status-high-bg border-status-high-border",
    title: "The request exceeded the response window",
    description:
      "Background scans continue executing asynchronously. Retry loading this view or check Scan Detail for live status.",
    primaryHref: "/dashboard/scans",
    primaryLabel: "Open Scans",
  },
  offline: {
    statusLabel: "OFFLINE",
    badge: "No network connection",
    accentClass: "border-t-strong",
    badgeClass: "text-ink-secondary bg-elevated border-subtle",
    title: "You appear to be offline",
    description:
      "Reconnect to the internet to fetch updated workspace data. Changes have not been submitted to the server.",
    primaryHref: "/dashboard",
    primaryLabel: "Retry when online",
  },
};

export function ErrorBoundaryPanel({
  kind,
  requestId = "ref_unavailable",
  workspace = "active-workspace",
  message,
  retryAfterSeconds = null,
  primaryHref,
  primaryLabel,
  hideReferenceCard = false,
  onRetry,
}: ErrorBoundaryPanelProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [cooldown, setCooldown] = useState<number>(
    retryAfterSeconds && retryAfterSeconds > 0 ? retryAfterSeconds : 0
  );

  useEffect(() => {
    if (retryAfterSeconds && retryAfterSeconds > 0) {
      setCooldown(retryAfterSeconds);
    } else {
      setCooldown(0);
    }
  }, [retryAfterSeconds]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const meta = BOUNDARY_META[kind];
  const displayMessage = kind === "500_fault" ? meta.description : message || meta.description;

  async function handleCopyId() {
    const result = await copyTextSafe(requestId);
    setCopyStatus(result.ok ? "copied" : "error");
    setTimeout(() => setCopyStatus("idle"), 2000);
  }

  return (
    <div
      role="alert"
      className={`w-full max-w-[600px] mx-auto rounded-inner bg-sheet border border-subtle border-t-2 ${meta.accentClass} p-6 sm:p-7 space-y-5 shadow-grounded`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-tag border text-xs font-medium ${meta.badgeClass}`}
        >
          {meta.badge}
        </span>
        <span className="text-xs text-ink-muted tabular-nums font-mono">{meta.statusLabel}</span>
      </div>

      <div>
        <h1 className="text-xl font-semibold text-ink-primary tracking-tight leading-snug">
          {meta.title}
        </h1>
        <p className="text-sm text-ink-secondary mt-2 leading-relaxed">{displayMessage}</p>
        {kind === "429_rate_limit" && cooldown > 0 && (
          <p className="text-xs text-accent mt-2 tabular-nums" aria-live="polite">
            Retry available in {cooldown}s (per Retry-After header).
          </p>
        )}
      </div>

      {!hideReferenceCard && (
        <div className="rounded-control bg-code border border-subtle px-4 py-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-ink-muted">Reference ID</span>
            <span className="font-mono text-ink-primary">{requestId}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-ink-muted">Workspace</span>
            <span className="text-ink-secondary truncate">{workspace}</span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2.5">
          {onRetry ? (
            <Button onClick={onRetry} disabled={kind === "429_rate_limit" && cooldown > 0}>
              {kind === "429_rate_limit" && cooldown > 0 ? `Retry in ${cooldown}s` : "Try again"}
            </Button>
          ) : (
            <Link
              href={primaryHref || meta.primaryHref}
              className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-4 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover transition-colors duration-quick"
            >
              {primaryLabel || meta.primaryLabel}
            </Link>
          )}
          <Link
            href="/trust"
            className="inline-flex items-center justify-center h-9 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-control border border-strong text-sm font-medium text-ink-primary hover:bg-interactive transition-colors duration-quick"
          >
            Trust Center
          </Link>
        </div>

        {!hideReferenceCard && (
          <button
            type="button"
            onClick={handleCopyId}
            aria-live="polite"
            className="inline-flex items-center gap-1.5 h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control border border-strong text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
          >
            {copyStatus === "copied" ? (
              <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copyStatus === "copied"
              ? "Copied reference"
              : copyStatus === "error"
              ? "Copy failed"
              : "Copy reference"}
          </button>
        )}
      </div>
    </div>
  );
}
