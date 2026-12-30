import React from "react";

export interface DomainTopologyAssetProps {
  readonly verifiedCount: number;
  readonly totalCount: number;
}

export function DomainTopologyAsset({
  verifiedCount,
  totalCount,
}: DomainTopologyAssetProps) {
  return (
    <div className="rounded-inner border border-subtle bg-code p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-1 max-w-md">
        <div className="text-xs font-medium text-accent">Domain verification gate</div>
        <p className="text-xs text-ink-secondary leading-relaxed">
          Public passive checks run on any valid origin. Deep authenticated modules require exact-host DNS TXT or{" "}
          <span className="font-mono text-ink-primary">.well-known</span> cryptographic proof.
        </p>
      </div>

      <svg
        viewBox="0 0 460 72"
        role="img"
        aria-label={`Domain ownership verification topology: ${verifiedCount} of ${totalCount} origins verified`}
        className="w-full max-w-[460px] h-auto shrink-0 select-none"
      >
        <rect x="4" y="12" width="122" height="48" rx="6" fill="#171614" stroke="#36332D" strokeWidth="1.25" />
        <text x="16" y="33" fill="#A6A094" fontSize="10" fontFamily="monospace">01 ORIGIN</text>
        <text x="16" y="49" fill="#F2EFE9" fontSize="11.5" fontWeight="600">Public Mode</text>

        <line x1="126" y1="36" x2="162" y2="36" stroke="#E2944B" strokeWidth="1.5" strokeDasharray="3 3" />
        <polygon points="162,32 170,36 162,40" fill="#E2944B" />

        <rect x="170" y="12" width="132" height="48" rx="6" fill="#21201C" stroke="#E2944B" strokeWidth="1.25" />
        <text x="182" y="33" fill="#F0AD6B" fontSize="10" fontFamily="monospace">02 CHALLENGE</text>
        <text x="182" y="49" fill="#F2EFE9" fontSize="11.5" fontWeight="600">DNS / HTTP Proof</text>

        <line x1="302" y1="36" x2="338" y2="36" stroke="#6AD2BA" strokeWidth="1.5" />
        <polygon points="338,32 346,36 338,40" fill="#6AD2BA" />

        <rect x="346" y="12" width="110" height="48" rx="6" fill="#171614" stroke="#6AD2BA" strokeWidth="1.25" />
        <text x="358" y="33" fill="#6AD2BA" fontSize="10" fontFamily="monospace">
          {verifiedCount}/{totalCount} READY
        </text>
        <text x="358" y="49" fill="#F2EFE9" fontSize="11.5" fontWeight="600">Deep Unlocked</text>
      </svg>
    </div>
  );
}

export interface CryptographicSealAssetProps {
  readonly digest?: string | null;
  readonly status?: string;
}

export function CryptographicSealAsset({
  digest,
  status = "ready",
}: CryptographicSealAssetProps) {
  const shortDigest = digest ? digest.slice(0, 14) : "pending-seal";
  const ready = status.toLowerCase() === "ready";

  return (
    <div className="inline-flex items-center gap-3 px-3 py-2 rounded-control bg-code border border-subtle">
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        role="img"
        aria-label="Cryptographic integrity seal"
        className="shrink-0"
      >
        <polygon
          points="16,2 28,9 28,23 16,30 4,23 4,9"
          fill="#171614"
          stroke={ready ? "#6AD2BA" : "#E2944B"}
          strokeWidth="1.5"
        />
        <circle cx="16" cy="16" r="5.5" fill="none" stroke={ready ? "#6AD2BA" : "#E2944B"} strokeWidth="1.25" />
        <path
          d={ready ? "M13.5 16.2L15.2 18L18.8 14.2" : "M16 13V16.5"}
          fill="none"
          stroke={ready ? "#6AD2BA" : "#E2944B"}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="min-w-0">
        <div className="text-[11px] font-medium text-ink-secondary">
          {ready ? "Immutable SHA-256 Seal" : "Artifact Sealing"}
        </div>
        <div className="font-mono text-xs text-ink-primary truncate">{shortDigest}</div>
      </div>
    </div>
  );
}

const PIPELINE_STAGES = [
  "queued",
  "validating",
  "discovering",
  "scanning",
  "normalizing",
  "reporting",
] as const;

export function ScanStageRailAsset({ state }: { readonly state: string }) {
  const normalized = state.toLowerCase();
  const isCompleted = normalized === "completed" || normalized === "completed_with_warnings";
  const activeIdx = isCompleted
    ? PIPELINE_STAGES.length
    : Math.max(0, PIPELINE_STAGES.indexOf(normalized as (typeof PIPELINE_STAGES)[number]));

  return (
    <div
      className="flex items-center gap-1"
      aria-label={`Pipeline stage: ${state.replace(/_/g, " ")}`}
    >
      {PIPELINE_STAGES.map((stage, idx) => {
        const done = idx < activeIdx;
        const current = idx === activeIdx && !isCompleted;
        return (
          <span
            key={stage}
            title={stage}
            className={`h-1.5 flex-1 rounded-full ${
              done
                ? "bg-status-verified-fg"
                : current
                ? "bg-action"
                : "bg-elevated"
            }`}
          />
        );
      })}
    </div>
  );
}
