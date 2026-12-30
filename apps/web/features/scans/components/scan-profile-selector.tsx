"use client";

import React from "react";
import { Check, Clock, Lock, ShieldCheck } from "lucide-react";
import {
  SCAN_PROFILES,
  type ScanProfileDefinition,
} from "@/features/scans/scan-profile-manifest";

export interface ScanProfileSelectorProps {
  readonly selectedProfileId: string;
  readonly onSelect: (profileId: string) => void;
  readonly targetVerified: boolean;
}

function renderProfileStatus(
  profile: ScanProfileDefinition,
  selected: boolean,
  targetVerified: boolean
) {
  if (profile.mode === "deep") {
    return targetVerified ? (
      <ShieldCheck
        className="w-4 h-4 text-status-verified-fg shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    ) : (
      <Lock
        className="w-4 h-4 text-status-medium-fg shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    );
  }
  if (selected) {
    return (
      <span className="w-4 h-4 rounded-full bg-action text-action-ink inline-flex items-center justify-center shrink-0">
        <Check className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="w-4 h-4 rounded-full border border-strong bg-code shrink-0"
    />
  );
}

export function ScanProfileSelector({
  selectedProfileId,
  onSelect,
  targetVerified,
}: ScanProfileSelectorProps) {
  const activeProfile =
    SCAN_PROFILES.find((p) => p.id === selectedProfileId) || SCAN_PROFILES[0];

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {SCAN_PROFILES.map((profile) => {
          const selected = profile.id === activeProfile.id;
          const deepLocked = profile.mode === "deep" && !targetVerified;

          return (
            <button
              key={profile.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(profile.id)}
              className={`group relative text-left rounded-outer p-4 min-h-11 border transition-colors duration-quick flex flex-col justify-between gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                selected
                  ? "bg-elevated border-action shadow-[inset_0_2px_0_0_var(--action-primary)]"
                  : "bg-sheet border-subtle hover:border-strong hover:bg-elevated/60"
              }`}
            >
              <div className="space-y-2 w-full">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[14px] font-semibold text-ink-primary leading-snug">
                    {profile.name}
                  </span>
                  {renderProfileStatus(profile, selected, targetVerified)}
                </div>

                <p className="text-[12.5px] text-ink-secondary leading-relaxed">
                  {profile.summary}
                </p>
              </div>

              <div className="pt-2 border-t border-subtle/80 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] w-full">
                <span className="inline-flex items-center gap-1 text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                  <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  {profile.durationEstimate}
                </span>
                {profile.mode === "deep" ? (
                  <span
                    className={`font-medium ${
                      deepLocked ? "text-status-medium-fg" : "text-status-verified-fg"
                    }`}
                  >
                    {deepLocked ? "Verification required" : "Domain verified"}
                  </span>
                ) : (
                  <span className="text-ink-muted font-mono whitespace-nowrap">{profile.engineCountLabel}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Engine Scope Strip */}
      <div className="rounded-inner bg-rail border border-subtle px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-ink-primary">
              Active engine manifest
            </span>
            <span className="px-1.5 py-0.5 rounded-tag bg-code border border-subtle font-mono text-[11px] text-accent">
              {activeProfile.engineCountLabel}
            </span>
          </div>
          <span className="text-[11.5px] text-ink-muted">{activeProfile.safetyNote}</span>
        </div>

        <ul className="flex flex-wrap gap-1.5" aria-label="Included audit engines">
          {activeProfile.includedEngines.map((engineLabel) => (
            <li
              key={engineLabel}
              className="px-2 py-1 rounded-tag bg-sheet border border-subtle text-[11.5px] text-ink-secondary"
            >
              {engineLabel}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
