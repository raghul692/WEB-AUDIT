"use client";

import React, { useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  Cpu,
  Menu,
  Palette,
  ShieldCheck,
  UserCircle,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SettingsSectionId } from "../types";

export interface SettingsNavItem {
  readonly id: SettingsSectionId;
  readonly label: string;
  readonly summary: string;
  readonly icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = [
  {
    id: "account",
    label: "Account & Profile",
    summary: "Identity, sessions, 2FA, danger zone",
    icon: UserCircle,
  },
  {
    id: "appearance",
    label: "Appearance & A11y",
    summary: "Theme, contrast, motion, shortcuts",
    icon: Palette,
  },
  {
    id: "application",
    label: "Application & AI",
    summary: "Labs, AI models, API keys, webhooks",
    icon: Cpu,
  },
  {
    id: "notifications",
    label: "Notifications",
    summary: "Channel matrix & quiet hours",
    icon: Bell,
  },
  {
    id: "privacy",
    label: "Privacy, Data & Audit",
    summary: "Exports, telemetry, activity log",
    icon: ShieldCheck,
  },
];

export interface SettingsSidebarProps {
  readonly activeSection: SettingsSectionId;
  readonly onSelectSection: (section: SettingsSectionId) => void;
  readonly dirtySections: ReadonlySet<SettingsSectionId>;
  readonly matchCounts?: Readonly<Partial<Record<SettingsSectionId, number>>>;
}

export function SettingsSidebar({
  activeSection,
  onSelectSection,
  dirtySections,
  matchCounts,
}: SettingsSidebarProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeItem =
    SETTINGS_NAV_ITEMS.find((item) => item.id === activeSection) ?? SETTINGS_NAV_ITEMS[0];

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = SETTINGS_NAV_ITEMS.length;
    let nextIndex = -1;

    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % total;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (index - 1 + total) % total;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = total - 1;
    }

    if (nextIndex < 0) return;
    event.preventDefault();
    const nextItem = SETTINGS_NAV_ITEMS[nextIndex];
    onSelectSection(nextItem.id);
    tabRefs.current[nextIndex]?.focus();
  }

  function selectFromMobile(section: SettingsSectionId) {
    onSelectSection(section);
    setMobileDrawerOpen(false);
  }

  return (
    <>
      {/* Mobile / Tablet Navigation (< 768px) */}
      <div className="md:hidden space-y-2">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen((prev) => !prev)}
          aria-expanded={mobileDrawerOpen}
          aria-controls="settings-mobile-nav-drawer"
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[8px] border border-subtle bg-sheet flex items-center justify-between gap-3 text-left"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Menu className="w-4 h-4 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[13.5px] font-medium text-ink-primary truncate">
              {activeItem.label}
            </span>
            {dirtySections.has(activeItem.id) && (
              <span
                aria-label="Unsaved changes"
                className="w-2 h-2 rounded-full bg-action shrink-0"
              />
            )}
          </span>
          {mobileDrawerOpen ? (
            <X className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
          )}
        </button>

        {mobileDrawerOpen && (
          <nav
            id="settings-mobile-nav-drawer"
            aria-label="Settings sections"
            className="rounded-[8px] border border-subtle bg-sheet p-1.5 space-y-1"
          >
            {SETTINGS_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeSection;
              const matches = matchCounts?.[item.id] ?? 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectFromMobile(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "w-full min-h-[44px] px-3 py-2 rounded-[6px] flex items-center justify-between gap-3 text-left transition-colors duration-quick",
                    isActive
                      ? "bg-elevated text-ink-primary border border-strong"
                      : "text-ink-secondary hover:bg-interactive hover:text-ink-primary border border-transparent"
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-[13.5px] font-medium truncate">{item.label}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    {matches > 0 && (
                      <span className="px-1.5 py-0.5 rounded-[4px] bg-accent-soft text-accent text-[11px] font-mono">
                        {matches}
                      </span>
                    )}
                    {dirtySections.has(item.id) && (
                      <span className="w-2 h-2 rounded-full bg-action" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Desktop Sticky Rail (>= 768px) */}
      <aside aria-label="Settings sections" className="hidden md:block w-60 shrink-0">
        <nav
          aria-label="Settings navigation"
          role="tablist"
          aria-orientation="vertical"
          className="sticky top-6 space-y-1"
        >
          {SETTINGS_NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            const isDirty = dirtySections.has(item.id);
            const matches = matchCounts?.[item.id] ?? 0;

            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`settings-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`settings-panel-${item.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectSection(item.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={cn(
                  "w-full px-3 py-2.5 rounded-[6px] border text-left flex items-start gap-2.5 transition-colors duration-quick ease-standard",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus",
                  isActive
                    ? "bg-sheet border-strong text-ink-primary"
                    : "bg-transparent border-transparent text-ink-secondary hover:bg-interactive/60 hover:text-ink-primary"
                )}
              >
                <Icon
                  className={cn(
                    "w-4 h-4 shrink-0 mt-0.5",
                    isActive ? "text-accent" : "text-ink-muted"
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-medium truncate">{item.label}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {matches > 0 && (
                        <span className="px-1.5 py-0.5 rounded-[4px] bg-accent-soft text-accent text-[11px] font-mono leading-none">
                          {matches}
                        </span>
                      )}
                      {isDirty && (
                        <span
                          title="Unsaved changes"
                          aria-label="Unsaved changes"
                          className="w-1.5 h-1.5 rounded-full bg-action"
                        />
                      )}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-ink-muted truncate mt-0.5">{item.summary}</p>
                </div>
              </button>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
