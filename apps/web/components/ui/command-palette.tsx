"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Globe, Search, X } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { quickUrlSchema } from "@/lib/validators";
import { useDialogFocus } from "@/components/ui/use-dialog-focus";

interface QuickNavItem {
  readonly label: string;
  readonly category: string;
  readonly href: string;
}

const QUICK_NAV: readonly QuickNavItem[] = [
  { label: "Overview", category: "Core", href: "/dashboard" },
  { label: "Projects", category: "Core", href: "/dashboard/projects" },
  { label: "Targets & Verification", category: "Core", href: "/dashboard/targets" },
  { label: "Scan Setup Wizard", category: "Core", href: "/dashboard/scan-setup" },
  { label: "Scans & Run History", category: "Core", href: "/dashboard/scans" },
  { label: "Findings Explorer", category: "Core", href: "/dashboard/findings" },
  { label: "Reports & PDF Export", category: "Core", href: "/dashboard/reports" },
  { label: "Integrations", category: "Workspace", href: "/dashboard/integrations" },
  { label: "Developer & API Keys", category: "Workspace", href: "/dashboard/developer" },
  { label: "Webhooks & Deliveries", category: "Workspace", href: "/dashboard/webhooks" },
  { label: "Team & Access Roles", category: "Workspace", href: "/dashboard/team" },
  { label: "Workspace Settings", category: "Workspace", href: "/dashboard/settings" },
  { label: "Audit Logs", category: "Workspace", href: "/dashboard/audit-logs" },
  { label: "Personal Account & MFA", category: "Workspace", href: "/dashboard/account" },
  { label: "Analytics & Trends", category: "Advanced", href: "/dashboard/analytics" },
  { label: "Schedules", category: "Advanced", href: "/dashboard/schedules" },
  { label: "CI/CD Gates", category: "Advanced", href: "/dashboard/ci-gates" },
  { label: "Evidence Vault", category: "Advanced", href: "/dashboard/evidence" },
  { label: "On-Call Monitor", category: "Advanced", href: "/dashboard/on-call" },
  { label: "API Playground", category: "Advanced", href: "/dashboard/api-playground" },
];

interface PaletteFinding {
  id: string;
  rule_id: string;
  title: string;
  severity: string;
  affected_asset: string;
}

interface PaletteOption {
  readonly id: string;
  readonly kind: "quick_url" | "finding" | "nav";
  readonly label: string;
  readonly meta: string;
  readonly href: string;
}

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly isPlatformAdmin?: boolean;
}

function buildOptions(
  trimmed: string,
  looksLikeUrl: boolean,
  findings: readonly PaletteFinding[],
  navItems: readonly QuickNavItem[]
): PaletteOption[] {
  const options: PaletteOption[] = [];

  if (looksLikeUrl) {
    options.push({
      id: "cmd-opt-quick-url",
      kind: "quick_url",
      label: `Review & launch audit for ${trimmed}`,
      meta: "Opens Scan Setup to confirm authorization",
      href: `/dashboard/scan-setup?quick_url=${encodeURIComponent(trimmed)}`,
    });
  }

  for (const f of findings) {
    options.push({
      id: `cmd-opt-finding-${f.id}`,
      kind: "finding",
      label: f.title,
      meta: f.rule_id,
      href: `/dashboard/findings?highlight=${encodeURIComponent(f.id)}&reset_filters=1`,
    });
  }

  for (const item of navItems) {
    options.push({
      id: `cmd-opt-nav-${item.href.replace(/\W+/g, "-")}`,
      kind: "nav",
      label: item.label,
      meta: item.category,
      href: item.href,
    });
  }

  return options;
}

export function CommandPalette({ open, onClose, isPlatformAdmin = false }: CommandPaletteProps) {
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState("");
  const [findings, setFindings] = useState<PaletteFinding[]>([]);
  const [loadError, setLoadError] = useState("");
  const [validationError, setValidationError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useDialogFocus(panelRef, { open, onClose });

  useEffect(() => {
    if (!open) {
      setQuery("");
      setValidationError("");
      setLoadError("");
      setActiveIndex(0);
      return;
    }

    let active = true;
    apiJson<unknown>("/api/v1/findings?limit=25")
      .then((res) => {
        if (!active) return;
        setFindings(normalizeList<PaletteFinding>(res));
        setLoadError("");
      })
      .catch((err) => {
        if (!active) return;
        setFindings([]);
        setLoadError(
          err instanceof Error ? err.message : "Could not load recent findings for search."
        );
      });

    return () => {
      active = false;
    };
  }, [open]);

  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();
  const looksLikeUrl = trimmed.includes(".") && !trimmed.includes(" ");

  const filteredFindings = useMemo(() => {
    if (!trimmed) return [];
    return findings
      .filter(
        (f) =>
          f.title.toLowerCase().includes(qLower) ||
          f.rule_id.toLowerCase().includes(qLower) ||
          f.affected_asset.toLowerCase().includes(qLower)
      )
      .slice(0, 6);
  }, [findings, qLower, trimmed]);

  const filteredNav = useMemo(() => {
    const base = isPlatformAdmin
      ? [...QUICK_NAV, { label: "Workers (Platform Ops)", category: "Ops", href: "/dashboard/workers" }]
      : QUICK_NAV;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(qLower) ||
        item.category.toLowerCase().includes(qLower)
    );
  }, [qLower, isPlatformAdmin]);

  const options = useMemo(
    () => buildOptions(trimmed, looksLikeUrl, filteredFindings, filteredNav),
    [trimmed, looksLikeUrl, filteredFindings, filteredNav]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open) return null;

  const safeActiveIndex = options.length > 0 ? Math.min(activeIndex, options.length - 1) : -1;
  const activeOption = safeActiveIndex >= 0 ? options[safeActiveIndex] : undefined;

  function activateOption(option: PaletteOption) {
    if (option.kind === "quick_url") {
      const parsed = quickUrlSchema.safeParse({ url: trimmed });
      if (!parsed.success) {
        setValidationError(parsed.error.errors[0]?.message || "Enter a valid website URL.");
        return;
      }
      onClose();
      router.push(`/dashboard/scan-setup?quick_url=${encodeURIComponent(parsed.data.url)}`);
      return;
    }
    onClose();
    router.push(option.href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (options.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      return;
    }
    if (e.key === "Enter" && activeOption) {
      e.preventDefault();
      activateOption(activeOption);
    }
  }

  const noResults = trimmed.length > 0 && options.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="dialog-backdrop-enter fixed inset-0 bg-canvas/85"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="dialog-panel-enter relative z-10 w-full max-w-[560px] rounded-[10px] bg-sheet border border-strong shadow-grounded overflow-hidden focus:outline-none"
      >
        <h2 id={titleId} className="sr-only">
          Workspace search and quick navigation
        </h2>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-subtle bg-rail">
          <Search className="w-4 h-4 text-accent shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <input
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOption?.id}
            aria-label="Search commands, findings, or paste a website URL"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setValidationError("");
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search pages, findings, or paste a URL…"
            className="w-full min-h-[28px] bg-transparent text-[13.5px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="h-9 w-9 min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-[36px] inline-flex items-center justify-center rounded-[6px] text-ink-secondary hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {validationError && (
            <div
              className="mx-1 my-1 px-3 py-2 rounded-[6px] bg-status-critical-bg border border-status-critical-border text-[12.5px] text-status-critical-fg"
              role="alert"
            >
              {validationError}
            </div>
          )}

          {loadError && (
            <div
              className="mx-1 my-1 px-3 py-2 rounded-[6px] bg-status-medium-bg border border-status-medium-border text-[12px] text-status-medium-fg"
              role="status"
            >
              Findings search unavailable: {loadError}
            </div>
          )}

          <ul id={listboxId} role="listbox" aria-label="Search results" className="space-y-1">
            {options.map((opt, idx) => {
              const isSelected = idx === safeActiveIndex;
              const isQuickUrl = opt.kind === "quick_url";
              const isFinding = opt.kind === "finding";
              const showFindingHeader = isFinding && (idx === 0 || options[idx - 1].kind !== "finding");
              const showNavHeader =
                opt.kind === "nav" && (idx === 0 || options[idx - 1].kind !== "nav");

              return (
                <React.Fragment key={opt.id}>
                  {showFindingHeader && (
                    <li
                      role="presentation"
                      className="px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted"
                    >
                      Matching Findings
                    </li>
                  )}
                  {showNavHeader && (
                    <li
                      role="presentation"
                      className="px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted flex items-center justify-between"
                    >
                      <span>Navigate</span>
                      <span className="font-normal normal-case tracking-normal">
                        Arrow keys · Enter · Esc
                      </span>
                    </li>
                  )}
                  <li
                    id={opt.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activateOption(opt)}
                    className={`w-full min-h-[38px] flex items-center justify-between gap-3 px-2.5 py-2 rounded-[6px] text-[13.5px] cursor-pointer transition-colors duration-quick ${
                      isQuickUrl
                        ? isSelected
                          ? "bg-accent-soft border border-accent-border text-ink-primary"
                          : "bg-elevated border border-accent-border text-ink-primary"
                        : isSelected
                        ? "bg-interactive text-ink-primary"
                        : "text-ink-secondary hover:bg-interactive hover:text-ink-primary"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isQuickUrl ? (
                        <Globe className="w-4 h-4 text-accent shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      ) : isFinding ? (
                        <AlertTriangle
                          className="w-3.5 h-3.5 text-status-high-fg shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : null}
                      <div className="min-w-0">
                        <div className="truncate font-medium">{opt.label}</div>
                        {isQuickUrl && (
                          <div className="text-[12px] text-ink-secondary">{opt.meta}</div>
                        )}
                      </div>
                    </div>
                    {isQuickUrl ? (
                      <ArrowRight className="w-4 h-4 text-accent shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <span
                        className={`text-[11.5px] shrink-0 ${
                          isFinding ? "font-mono text-accent" : "text-ink-muted"
                        }`}
                      >
                        {opt.meta}
                      </span>
                    )}
                  </li>
                </React.Fragment>
              );
            })}
          </ul>

          {noResults && (
            <div className="py-8 px-4 text-center space-y-2.5">
              <div className="text-[13.5px] font-semibold text-ink-primary">
                No pages or findings match &ldquo;{trimmed}&rdquo;
              </div>
              <p className="text-[12.5px] text-ink-muted">
                Try a rule ID, domain name, or paste a public URL to open Scan Setup.
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="min-h-[32px] px-3 rounded-[6px] border border-strong text-[12.5px] font-medium text-ink-primary hover:bg-interactive"
              >
                Clear search
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
