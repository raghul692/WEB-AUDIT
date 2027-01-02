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
  readonly deepEnabled?: boolean;
}

function renderIndicator(
  profile: ScanProfileDefinition,
  selected: boolean,
  deepDisabled: boolean,
  targetVerified: boolean
) {
  if (deepDisabled) {
    return (
      <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" strokeWidth={1.75} aria-hidden="true" />
    );
  }
  if (profile.mode === "deep" && !targetVerified) {
    return (
      <Lock
        className="w-3.5 h-3.5 text-status-medium-fg shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    );
  }
  if (profile.mode === "deep" && targetVerified) {
    return (
      <ShieldCheck
        className="w-3.5 h-3.5 text-status-verified-fg shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    );
  }
  if (selected) {
    return (
      <span className="w-4 h-4 rounded-full bg-action text-action-ink inline-flex items-center justify-center shrink-0">
        <Check className="w-2.5 h-2.5" strokeWidth={2.75} aria-hidden="true" />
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
  deepEnabled = false,
}: ScanProfileSelectorProps) {
  const activeProfile =
    SCAN_PROFILES.find((p) => p.id === selectedProfileId) || SCAN_PROFILES[0];

  return (
    <div className="space-y-3">
      <div
        role="radiogroup"
        aria-label="Inspection profile"
        className="rounded-inner border border-subtle bg-sheet divide-y divide-subtle overflow-hidden"
      >
        {SCAN_PROFILES.map((profile) => {
          const isDeep = profile.mode === "deep";
          const deepDisabled = isDeep && !deepEnabled;
          const selected = !deepDisabled && profile.id === activeProfile.id;

          return (
            <button
              key={profile.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={deepDisabled}
              onClick={() => {
                if (!deepDisabled) onSelect(profile.id);
              }}
              className={`w-full text-left px-4 py-3.5 min-h-[44px] flex items-start justify-between gap-4 border-l-2 transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus ${
                deepDisabled
                  ? "border-l-transparent bg-rail/60 opacity-60 cursor-not-allowed"
                  : selected
                  ? "border-l-action bg-elevated/80"
                  : "border-l-transparent hover:bg-elevated/40"
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="pt-0.5">
                  {renderIndicator(profile, selected, deepDisabled, targetVerified)}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-ink-primary">
                      {profile.name}
                    </span>
                    {deepDisabled ? (
                      <span className="px-1.5 py-0.5 rounded-tag bg-code border border-subtle text-[10.5px] font-medium text-ink-muted">
                        Disabled in this instance
                      </span>
                    ) : isDeep ? (
                      <span
                        className={`px-1.5 py-0.5 rounded-tag text-[10.5px] font-medium ${
                          targetVerified
                            ? "bg-status-verified-bg text-status-verified-fg border border-status-verified-border"
                            : "bg-status-medium-bg text-status-medium-fg border border-status-medium-border"
                        }`}
                      >
                        {targetVerified ? "Domain verified" : "Requires verified owner"}
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono text-ink-muted">
                        {profile.engineCountLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] text-ink-secondary leading-relaxed">
                    {deepDisabled
                      ? "Disabled on this server (SCAN_DEEP_ENABLED=false). Public passive audits require no repository or database access."
                      : profile.summary}
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-muted tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                {profile.durationEstimate}
              </span>
            </button>
          );
        })}
      </div>

      {/* Concise engine scope strip */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[11.5px] text-ink-muted">
        <span className="text-ink-secondary font-medium">Checks included:</span>
        {activeProfile.includedEngines.map((engineLabel) => (
          <span
            key={engineLabel}
            className="px-1.5 py-0.5 rounded-tag bg-code border border-subtle text-[11px] text-ink-secondary"
          >
            {engineLabel}
          </span>
        ))}
      </div>
    </div>
  );
}
