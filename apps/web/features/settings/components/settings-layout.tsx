"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  SETTINGS_SEARCH_INDEX,
  type SettingsSearchEntry,
  type SettingsSectionId,
} from "../types";
import type { SettingsToast } from "../use-settings-store";
import { SETTINGS_NAV_ITEMS, SettingsSidebar } from "./settings-sidebar";

export interface SettingsLayoutProps {
  readonly activeSection: SettingsSectionId;
  readonly onSectionChange: (section: SettingsSectionId, anchorId?: string) => void;
  readonly dirtySections: ReadonlySet<SettingsSectionId>;
  readonly loading: boolean;
  readonly loadError: string;
  readonly rateLimitRemaining: number;
  readonly toast: SettingsToast | null;
  readonly onRetry: () => void;
  readonly onDismissToast: () => void;
  readonly onDiscardUnsavedAndSwitch?: (nextSection: SettingsSectionId) => void;
  readonly children: React.ReactNode;
}

function filterSearchEntries(query: string): readonly SettingsSearchEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  return SETTINGS_SEARCH_INDEX.filter((entry) => {
    const haystack = `${entry.title} ${entry.description} ${entry.keywords.join(" ")}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

function buildMatchCounts(
  entries: readonly SettingsSearchEntry[]
): Partial<Record<SettingsSectionId, number>> {
  const counts: Partial<Record<SettingsSectionId, number>> = {};
  for (const entry of entries) {
    counts[entry.section] = (counts[entry.section] ?? 0) + 1;
  }
  return counts;
}

export function SettingsLayout({
  activeSection,
  onSectionChange,
  dirtySections,
  loading,
  loadError,
  rateLimitRemaining,
  toast,
  onRetry,
  onDismissToast,
  onDiscardUnsavedAndSwitch,
  children,
}: SettingsLayoutProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [pendingSwitch, setPendingSwitch] = useState<{
    section: SettingsSectionId;
    anchorId?: string;
  } | null>(null);

  const searchResults = useMemo(() => filterSearchEntries(searchQuery), [searchQuery]);
  const matchCounts = useMemo(
    () => (searchQuery.trim() ? buildMatchCounts(searchResults) : undefined),
    [searchQuery, searchResults]
  );

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchResults.length]);

  useEffect(() => {
    function handleQuickShortcut(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
    window.addEventListener("keydown", handleQuickShortcut);
    return () => window.removeEventListener("keydown", handleQuickShortcut);
  }, []);

  function requestSectionNavigation(section: SettingsSectionId, anchorId?: string) {
    if (section !== activeSection && dirtySections.has(activeSection)) {
      setPendingSwitch({ section, anchorId });
      return;
    }
    onSectionChange(section, anchorId);
  }

  function handleSelectSearchEntry(entry: SettingsSearchEntry) {
    setSearchQuery("");
    setSearchFocused(false);
    requestSectionNavigation(entry.section, entry.anchorId);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setSearchQuery("");
      setSearchFocused(false);
      searchInputRef.current?.blur();
      return;
    }
    if (searchResults.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % searchResults.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = searchResults[highlightedIndex];
      if (target) handleSelectSearchEntry(target);
    }
  }

  function confirmUnsavedSwitch() {
    if (!pendingSwitch) return;
    onDiscardUnsavedAndSwitch?.(pendingSwitch.section);
    onSectionChange(pendingSwitch.section, pendingSwitch.anchorId);
    setPendingSwitch(null);
  }

  const showDropdown = searchFocused && searchQuery.trim().length > 0;
  const sectionMeta =
    SETTINGS_NAV_ITEMS.find((item) => item.id === activeSection) ?? SETTINGS_NAV_ITEMS[0];

  return (
    <div className="max-w-[1160px] mx-auto space-y-6">
      {/* Top Header + Quick Search Settings (Cmd/Ctrl + K) */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-subtle">
        <div>
          <h1 className="text-[24px] font-semibold text-ink-primary tracking-[-0.025em]">
            Settings
          </h1>
          <p className="text-[13.5px] text-ink-secondary mt-1">
            Configure personal identity, accessibility surfaces, AI defaults, notifications, and privacy controls.
          </p>
        </div>

        <div className="relative w-full lg:w-[340px]">
          <label htmlFor="quick-search-settings" className="sr-only">
            Quick Search Settings
          </label>
          <div className="flex items-center rounded-[6px] border border-strong bg-code px-3 h-10 min-h-[44px] sm:min-h-[38px] focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-focus">
            <Search className="w-4 h-4 text-ink-muted shrink-0 mr-2" aria-hidden="true" />
            <input
              ref={searchInputRef}
              id="quick-search-settings"
              type="search"
              role="combobox"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => {
                window.setTimeout(() => setSearchFocused(false), 150);
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Quick Search Settings..."
              aria-expanded={showDropdown}
              aria-controls="settings-search-results"
              aria-autocomplete="list"
              aria-activedescendant={
                showDropdown && searchResults[highlightedIndex]
                  ? `settings-opt-${searchResults[highlightedIndex].id}`
                  : undefined
              }
              className="w-full bg-transparent text-[16px] md:text-[13px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear settings search"
                onClick={() => setSearchQuery("")}
                className="text-ink-muted hover:text-ink-primary p-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[4px] border border-subtle bg-elevated text-[11px] font-mono text-ink-muted shrink-0"
              >
                /
              </kbd>
            )}
          </div>

          {showDropdown && (
            <div
              id="settings-search-results"
              role="listbox"
              aria-label="Matching settings"
              className="absolute right-0 left-0 mt-1.5 z-40 rounded-[8px] border border-strong bg-elevated shadow-grounded overflow-hidden max-h-72 overflow-y-auto"
            >
              {searchResults.length === 0 ? (
                <div className="px-4 py-5 text-center text-[13px] text-ink-muted">
                  No settings match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                searchResults.map((entry, idx) => (
                  <button
                    key={entry.id}
                    id={`settings-opt-${entry.id}`}
                    type="button"
                    role="option"
                    aria-selected={idx === highlightedIndex}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectSearchEntry(entry);
                    }}
                    className={cn(
                      "w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 border-b border-subtle last:border-b-0 transition-colors duration-quick",
                      idx === highlightedIndex ? "bg-interactive" : "hover:bg-interactive/60"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-ink-primary truncate">
                        {entry.title}
                      </div>
                      <div className="text-[11.5px] text-ink-muted truncate">
                        {entry.description}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-accent uppercase shrink-0">
                      {entry.section}
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </header>

      {/* Inline Live Toast & Rate-Limit Feedback */}
      <div aria-live="polite" className="space-y-2">
        {rateLimitRemaining > 0 && (
          <div
            role="status"
            className="rounded-[6px] border border-status-high-border bg-status-high-bg px-4 py-2.5 text-[13px] text-status-high-fg flex items-center gap-2.5"
          >
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              Sensitive account mutations are temporarily throttled. Try again in {rateLimitRemaining}s.
            </span>
          </div>
        )}

        {toast && (
          <div
            role={toast.tone === "error" ? "alert" : "status"}
            className={cn(
              "rounded-[6px] border px-4 py-2.5 text-[13px] flex items-center justify-between gap-3",
              toast.tone === "success" &&
                "bg-status-verified-bg border-status-verified-border text-status-verified-fg",
              toast.tone === "error" &&
                "bg-status-critical-bg border-status-critical-border text-status-critical-fg",
              toast.tone === "info" &&
                "bg-elevated border-strong text-ink-secondary"
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              {toast.tone === "error" ? (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{toast.message}</span>
            </span>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Dismiss notification"
              className="text-current opacity-80 hover:opacity-100 p-1 shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-[8px] border border-status-critical-border bg-status-critical-bg px-4 py-3 text-[13px] text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {/* Two-Column Responsive SaaS Grid */}
      <div className="flex flex-col md:flex-row gap-6 lg:gap-8 items-start">
        <SettingsSidebar
          activeSection={activeSection}
          onSelectSection={(sec) => requestSectionNavigation(sec)}
          dirtySections={dirtySections}
          matchCounts={matchCounts}
        />

        <main
          id={`settings-panel-${activeSection}`}
          role="tabpanel"
          aria-labelledby={`settings-tab-${activeSection}`}
          className="flex-1 min-w-0 w-full space-y-5"
        >
          {loading ? (
            <div className="space-y-4" aria-label="Loading settings">
              <div className="rounded-[8px] border border-subtle bg-sheet p-5 space-y-3">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-3.5 w-80 max-w-full" />
                <div className="pt-2 space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              </div>
              <div className="rounded-[8px] border border-subtle bg-sheet p-5 space-y-3">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-16 w-full" />
              </div>
            </div>
          ) : (
            <>
              <div className="sr-only">Active section: {sectionMeta.label}</div>
              {children}
            </>
          )}
        </main>
      </div>

      {/* Unsaved Changes Navigation Guard Modal */}
      <Modal
        open={pendingSwitch !== null}
        onClose={() => setPendingSwitch(null)}
        title="Unsaved changes in current section"
        description="You modified settings in this section. Switching tabs now will discard your unpersisted edits."
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setPendingSwitch(null)}>
              Stay on {sectionMeta.label}
            </Button>
            <Button type="button" variant="destructive" onClick={confirmUnsavedSwitch}>
              Discard &amp; switch
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-secondary">
          Save your changes using the bottom action bar before switching sections, or discard them to continue.
        </p>
      </Modal>
    </div>
  );
}
