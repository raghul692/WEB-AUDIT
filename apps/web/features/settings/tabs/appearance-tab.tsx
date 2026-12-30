"use client";

import React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { SettingCard } from "../components/setting-card";
import { ToggleRow } from "../components/toggle-row";
import {
  DEFAULT_APPEARANCE_CONFIG,
  type AccessibilityConfig,
  type FocusIndicatorStyle,
  type FontScale,
  type ThemeMode,
} from "../types";
import { AppearanceShortcutsCard } from "./appearance-shortcuts-card";

export interface AppearanceTabProps {
  readonly appearance: AccessibilityConfig;
  readonly highlightedAnchorId?: string | null;
  readonly onUpdateAppearance: (next: AccessibilityConfig) => Promise<void>;
}

interface ThemeOptionMeta {
  readonly id: ThemeMode;
  readonly label: string;
  readonly description: string;
  readonly icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  readonly previewCanvasClass: string;
  readonly previewCardClass: string;
  readonly previewAccentClass: string;
}

const THEME_OPTIONS: readonly ThemeOptionMeta[] = [
  {
    id: "dark",
    label: "Precision Dark",
    description: "Obsidian low-glare console",
    icon: Moon,
    previewCanvasClass: "bg-[#111110] border-[#2E2B25]",
    previewCardClass: "bg-[#1B1A17] border-[#2E2B25]",
    previewAccentClass: "bg-[#E5984C]",
  },
  {
    id: "light",
    label: "Daylight Stone",
    description: "High-legibility paper surface",
    icon: Sun,
    previewCanvasClass: "bg-[#FAF9F6] border-[#DDD8CE]",
    previewCardClass: "bg-[#FFFFFF] border-[#E5E2DC]",
    previewAccentClass: "bg-[#B8681C]",
  },
  {
    id: "system",
    label: "System Sync",
    description: "Follows OS color scheme",
    icon: Monitor,
    previewCanvasClass: "bg-gradient-to-r from-[#111110] via-[#111110] to-[#FAF9F6] border-[#7C7466]",
    previewCardClass: "bg-[#22201C] border-[#7C7466]",
    previewAccentClass: "bg-[#E5984C]",
  },
];

const FONT_SCALE_OPTIONS: readonly {
  id: FontScale;
  label: string;
  pxLabel: string;
}[] = [
  { id: "sm", label: "Compact", pxLabel: "13px" },
  { id: "md", label: "Default", pxLabel: "14px" },
  { id: "lg", label: "Comfortable", pxLabel: "16px" },
];

const FOCUS_OPTIONS: readonly {
  id: FocusIndicatorStyle;
  label: string;
  description: string;
}[] = [
  {
    id: "standard",
    label: "Standard Ring (2px)",
    description: "Subtle amber hairline outline on keyboard focus",
  },
  {
    id: "enhanced",
    label: "Enhanced Screen-Reader Ring (3px)",
    description: "High-visibility double-offset ring for assistive navigation",
  },
];

export function AppearanceTab({
  appearance,
  highlightedAnchorId,
  onUpdateAppearance,
}: AppearanceTabProps) {
  function patchAppearance(partial: Partial<AccessibilityConfig>) {
    void onUpdateAppearance({
      ...appearance,
      ...partial,
    });
  }

  return (
    <div className="space-y-5">
      {/* 1. Theme & Surface Mode */}
      <SettingCard
        id="setting-appearance-theme"
        title="Theme & Surface Mode"
        description="Applied immediately via document attributes and cached locally to prevent flash of unstyled content."
        highlighted={highlightedAnchorId === "setting-appearance-theme"}
      >
        <div
          role="radiogroup"
          aria-label="Interface theme"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = appearance.theme === option.id;

            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => patchAppearance({ theme: option.id })}
                className={cn(
                  "rounded-[8px] border p-3 text-left transition-colors duration-quick ease-standard",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  selected
                    ? "border-focus bg-elevated"
                    : "border-subtle bg-code/50 hover:border-strong hover:bg-elevated/60"
                )}
              >
                <div
                  aria-hidden="true"
                  className={cn(
                    "h-16 rounded-[6px] border p-2 flex flex-col justify-between mb-3",
                    option.previewCanvasClass
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className={cn("h-2 w-8 rounded-[2px]", option.previewAccentClass)} />
                    <span className="h-2 w-2 rounded-full bg-[#7C7466]/60" />
                  </div>
                  <div className={cn("h-7 rounded-[4px] border p-1.5 space-y-1", option.previewCardClass)}>
                    <div className="h-1.5 w-10 rounded-[2px] bg-[#7C7466]/50" />
                    <div className="h-1.5 w-6 rounded-[2px] bg-[#7C7466]/35" />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-primary">
                    <Icon className="w-3.5 h-3.5 text-accent" strokeWidth={1.75} aria-hidden="true" />
                    {option.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-3.5 w-3.5 rounded-full border flex items-center justify-center",
                      selected ? "border-focus" : "border-strong"
                    )}
                  >
                    {selected && <span className="h-2 w-2 rounded-full bg-action" />}
                  </span>
                </div>
                <p className="text-[12px] text-ink-muted mt-0.5">{option.description}</p>
              </button>
            );
          })}
        </div>
      </SettingCard>

      {/* 2. Typography, Contrast, Motion & ARIA Focus */}
      <SettingCard
        id="setting-appearance-a11y"
        title="Accessibility & Typography"
        description="Tune root font scale, contrast compliance, animation suppression, and keyboard focus indicators."
        highlighted={highlightedAnchorId === "setting-appearance-a11y"}
      >
        {/* Font Scale Selector */}
        <div className="space-y-2 pb-4 border-b border-subtle">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13.5px] font-medium text-ink-primary">Font scale</div>
              <p className="text-[12.5px] text-ink-muted">
                Scales root typography tokens proportionally without breaking table density.
              </p>
            </div>
            <div
              role="radiogroup"
              aria-label="Font scale"
              className="inline-flex rounded-[6px] border border-subtle bg-code p-0.5"
            >
              {FONT_SCALE_OPTIONS.map((opt) => {
                const selected = appearance.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => patchAppearance({ fontScale: opt.id })}
                    className={cn(
                      "px-3 py-1.5 min-h-[36px] rounded-[5px] text-[12.5px] font-medium transition-colors duration-quick",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
                      selected
                        ? "bg-elevated text-ink-primary border border-strong"
                        : "text-ink-muted hover:text-ink-primary border border-transparent"
                    )}
                  >
                    {opt.label}{" "}
                    <span className="font-mono text-[11px] opacity-75">({opt.pxLabel})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Contrast & Motion Switches */}
        <div className="divide-y divide-subtle">
          <ToggleRow
            label="High-contrast mode"
            description="Increases hairline border luminance, muted text contrast (>= 7:1 target), and control boundaries."
            checked={appearance.highContrast}
            onCheckedChange={(checked) => patchAppearance({ highContrast: checked })}
          />

          <ToggleRow
            label="Reduced motion"
            description="Suppresses non-essential CSS transitions, skeleton pulse animations, and scroll smoothing."
            checked={appearance.reducedMotion}
            onCheckedChange={(checked) => patchAppearance({ reducedMotion: checked })}
          />
        </div>

        {/* Focus Indicator Style */}
        <div className="pt-4 border-t border-subtle space-y-2.5">
          <div>
            <div className="text-[13.5px] font-medium text-ink-primary">
              Screen-reader &amp; keyboard focus indicators
            </div>
            <p className="text-[12.5px] text-ink-muted">
              Choose how interactive controls highlight during Tab and assistive cursor navigation.
            </p>
          </div>
          <div role="radiogroup" aria-label="Focus indicator style" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {FOCUS_OPTIONS.map((option) => {
              const selected = appearance.focusIndicator === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => patchAppearance({ focusIndicator: option.id })}
                  className={cn(
                    "rounded-[6px] border p-3 text-left transition-colors duration-quick",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                    selected
                      ? "border-focus bg-elevated"
                      : "border-subtle bg-code/40 hover:border-strong"
                  )}
                >
                  <div className="text-[13px] font-medium text-ink-primary">{option.label}</div>
                  <div className="text-[12px] text-ink-muted mt-0.5">{option.description}</div>
                </button>
              );
            })}
          </div>
        </div>
      </SettingCard>

      {/* 3. Keyboard Shortcuts */}
      <AppearanceShortcutsCard
        bindings={appearance.shortcutBindings}
        highlighted={highlightedAnchorId === "setting-appearance-shortcuts"}
        onUpdateBinding={(id, keys) =>
          patchAppearance({
            shortcutBindings: {
              ...appearance.shortcutBindings,
              [id]: keys,
            },
          })
        }
        onResetBindings={() =>
          patchAppearance({
            shortcutBindings: { ...DEFAULT_APPEARANCE_CONFIG.shortcutBindings },
          })
        }
      />
    </div>
  );
}
