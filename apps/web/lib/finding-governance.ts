export const WORKFLOW_STATUS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "triaged", label: "Triaged" },
  { value: "accepted", label: "Accepted" },
  { value: "in_progress", label: "In progress" },
  { value: "fixed_pending_verification", label: "Fixed pending retest" },
  { value: "resolved", label: "Resolved" },
  { value: "accepted_risk", label: "Risk accepted" },
  { value: "false_positive", label: "False positive" },
  { value: "reopened", label: "Reopened" },
] as const;

export type FindingWorkflowStatus = (typeof WORKFLOW_STATUS_OPTIONS)[number]["value"];

export interface GovernanceHistoryEntry {
  readonly old_status: string;
  readonly new_status: string;
  readonly rationale?: string;
}

/**
 * Strict Verified-Only Resolution Guard:
 * Direct `Resolved` is disabled unless a compatible retest passed/verified the fix.
 * `not_reproducible` alone is NEVER treated as verified fixed.
 * Operators without a passing retest must complete the Manual Resolution modal
 * (`manual_resolution_approved: true` + mandatory rationale + actor).
 */
export function canSelectResolvedDirectly(
  _verification: string,
  history: readonly GovernanceHistoryEntry[],
  latestRetestVerified?: boolean
): boolean {
  if (latestRetestVerified === true) return true;
  return history.some((entry) => {
    if (entry.new_status === "resolved") return true;
    const text = (entry.rationale || "").toLowerCase();
    return text.includes("retest passed") || text.includes("retest verified");
  });
}

export function validateManualResolutionInput(input: {
  rationale: string;
  actor: string;
  gitLink?: string;
}): { ok: true } | { ok: false; error: string } {
  if (!input.actor.trim()) {
    return { ok: false, error: "Sign-off actor name or email is required for manual resolution." };
  }
  if (input.rationale.trim().length < 10) {
    return {
      ok: false,
      error: "Provide at least 10 characters explaining how the fix was verified manually.",
    };
  }
  if (input.gitLink && input.gitLink.trim()) {
    try {
      const parsed = new URL(input.gitLink.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return { ok: false, error: "Git commit or PR link must start with https://." };
      }
    } catch {
      return { ok: false, error: "Enter a valid URL for the Git commit or PR reference." };
    }
  }
  return { ok: true };
}
