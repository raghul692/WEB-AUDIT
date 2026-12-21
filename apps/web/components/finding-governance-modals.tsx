"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validateManualResolutionInput } from "@/lib/finding-governance";

export type ActiveGovernanceModal =
  | null
  | "severity"
  | "risk_acceptance"
  | "false_positive"
  | "manual_resolution";

export interface WorkspaceMemberOption {
  user_id: string;
  email: string;
  role: string;
}

export interface FindingGovernanceModalsProps {
  readonly activeModal: ActiveGovernanceModal;
  readonly currentSeverity: string;
  readonly currentAssigneeId?: string;
  readonly currentDueAt?: string;
  readonly members: readonly WorkspaceMemberOption[];
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSubmitPatch: (
    payload: Record<string, unknown>,
    successMessage: string
  ) => Promise<void>;
}

const SEVERITY_OPTIONS = ["critical", "high", "medium", "low", "informational"] as const;

const SELECT_CLASS =
  "w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";

const TEXTAREA_CLASS =
  "w-full p-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus";

export function FindingGovernanceModals({
  activeModal,
  currentSeverity,
  currentAssigneeId = "",
  currentDueAt = "",
  members,
  busy,
  onClose,
  onSubmitPatch,
}: FindingGovernanceModalsProps) {
  const [severity, setSeverity] = useState(currentSeverity);
  const [severityRationale, setSeverityRationale] = useState("");
  const [riskExpiresAt, setRiskExpiresAt] = useState("");
  const [riskRationale, setRiskRationale] = useState("");
  const [fpRationale, setFpRationale] = useState("");
  const [actor, setActor] = useState("");
  const [assigneeId, setAssigneeId] = useState(currentAssigneeId);
  const [dueAt, setDueAt] = useState(currentDueAt ? currentDueAt.slice(0, 10) : "");
  const [gitLink, setGitLink] = useState("");
  const [manualRationale, setManualRationale] = useState("");
  const [approveManualResolve, setApproveManualResolve] = useState(false);
  const [localError, setLocalError] = useState("");

  function resetAndClose() {
    setLocalError("");
    onClose();
  }

  async function handleSeveritySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (severityRationale.trim().length < 5) {
      setLocalError("Rationale is required to override automated severity.");
      return;
    }
    setLocalError("");
    await onSubmitPatch(
      { severity, rationale: severityRationale.trim() },
      `Severity overridden to ${severity}.`
    );
    setSeverityRationale("");
    onClose();
  }

  async function handleRiskAcceptanceSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!riskExpiresAt) {
      setLocalError("Risk acceptance requires an explicit expiry date.");
      return;
    }
    if (riskRationale.trim().length < 5) {
      setLocalError("Compensating controls or business rationale is required.");
      return;
    }
    setLocalError("");
    await onSubmitPatch(
      {
        status: "accepted_risk",
        accepted_risk_expires_at: new Date(`${riskExpiresAt}T23:59:59Z`).toISOString(),
        rationale: riskRationale.trim(),
      },
      `Risk accepted until ${riskExpiresAt}.`
    );
    setRiskRationale("");
    onClose();
  }

  async function handleFalsePositiveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (fpRationale.trim().length < 5) {
      setLocalError("False-positive dispute requires technical justification.");
      return;
    }
    setLocalError("");
    await onSubmitPatch(
      { status: "false_positive", rationale: fpRationale.trim() },
      "Finding disputed and marked false positive."
    );
    setFpRationale("");
    onClose();
  }

  function buildManualPayload(): { payload?: Record<string, unknown>; error?: string } {
    const payload: Record<string, unknown> = {};
    if (assigneeId) payload.assignee_user_id = assigneeId;
    if (dueAt) payload.due_at = new Date(`${dueAt}T23:59:59Z`).toISOString();

    if (approveManualResolve) {
      const check = validateManualResolutionInput({
        rationale: manualRationale,
        actor,
        gitLink,
      });
      if (!check.ok) return { error: check.error };
      const refSuffix = gitLink.trim() ? ` | Ref: ${gitLink.trim()}` : "";
      payload.status = "resolved";
      payload.manual_resolution_approved = true;
      payload.rationale = `[Actor: ${actor.trim()}] ${manualRationale.trim()}${refSuffix}`;
    } else if (manualRationale.trim() || gitLink.trim()) {
      const refSuffix = gitLink.trim() ? ` (Ref: ${gitLink.trim()})` : "";
      payload.rationale = `${manualRationale.trim() || "Assignment updated"}${refSuffix}`;
    }

    if (Object.keys(payload).length === 0) {
      return {
        error: "Update assignee, due date, or approve manual resolution before saving.",
      };
    }
    return { payload };
  }

  async function handleManualResolutionSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { payload, error } = buildManualPayload();
    if (error || !payload) {
      setLocalError(error || "Invalid update.");
      return;
    }
    setLocalError("");
    await onSubmitPatch(
      payload,
      approveManualResolve
        ? "Finding manually resolved with signed rationale."
        : "Triage ownership updated."
    );
    setManualRationale("");
    setApproveManualResolve(false);
    onClose();
  }

  return (
    <>
      <Modal
        open={activeModal === "severity"}
        onClose={resetAndClose}
        title="Override severity classification"
        description="Analyst or Admin override recorded permanently in finding history and workspace audit logs."
        footer={
          <>
            <Button variant="outline" onClick={resetAndClose}>
              Cancel
            </Button>
            <Button type="submit" form="severity-override-form" loading={busy}>
              Apply severity override
            </Button>
          </>
        }
      >
        <form id="severity-override-form" onSubmit={handleSeveritySubmit} className="space-y-3.5">
          {localError && (
            <p className="text-[12.5px] text-status-critical-fg" role="alert">
              {localError}
            </p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="override-severity" className="block text-[13px] font-medium text-ink-secondary">
              New severity
            </label>
            <select
              id="override-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className={`${SELECT_CLASS} capitalize`}
            >
              {SEVERITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="severity-rationale" className="block text-[13px] font-medium text-ink-secondary">
              Mandatory rationale
            </label>
            <textarea
              id="severity-rationale"
              rows={3}
              required
              value={severityRationale}
              onChange={(e) => setSeverityRationale(e.target.value)}
              placeholder="Explain why impact differs in this environment…"
              className={TEXTAREA_CLASS}
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={activeModal === "risk_acceptance"}
        onClose={resetAndClose}
        title="Accept risk with expiry"
        description="Accepted findings remain excluded from active open counts until the review date expires."
        footer={
          <>
            <Button variant="outline" onClick={resetAndClose}>
              Cancel
            </Button>
            <Button type="submit" form="risk-acceptance-form" loading={busy}>
              Confirm risk acceptance
            </Button>
          </>
        }
      >
        <form id="risk-acceptance-form" onSubmit={handleRiskAcceptanceSubmit} className="space-y-3.5">
          {localError && (
            <p className="text-[12.5px] text-status-critical-fg" role="alert">
              {localError}
            </p>
          )}
          <Input
            label="Expiry review date (UTC)"
            type="date"
            required
            value={riskExpiresAt}
            onChange={(e) => setRiskExpiresAt(e.target.value)}
            className="tabular-nums"
          />
          <div className="space-y-1.5">
            <label htmlFor="risk-rationale" className="block text-[13px] font-medium text-ink-secondary">
              Compensating controls &amp; justification
            </label>
            <textarea
              id="risk-rationale"
              rows={3}
              required
              value={riskRationale}
              onChange={(e) => setRiskRationale(e.target.value)}
              placeholder="Document compensating controls or business boundary…"
              className={TEXTAREA_CLASS}
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={activeModal === "false_positive"}
        onClose={resetAndClose}
        title="Dispute false positive"
        description="Requires technical verification explaining why this observation cannot occur on the target."
        footer={
          <>
            <Button variant="outline" onClick={resetAndClose}>
              Cancel
            </Button>
            <Button type="submit" form="false-positive-form" loading={busy}>
              Submit dispute
            </Button>
          </>
        }
      >
        <form id="false-positive-form" onSubmit={handleFalsePositiveSubmit} className="space-y-3.5">
          {localError && (
            <p className="text-[12.5px] text-status-critical-fg" role="alert">
              {localError}
            </p>
          )}
          <div className="space-y-1.5">
            <label htmlFor="fp-rationale" className="block text-[13px] font-medium text-ink-secondary">
              Technical justification
            </label>
            <textarea
              id="fp-rationale"
              rows={4}
              required
              value={fpRationale}
              onChange={(e) => setFpRationale(e.target.value)}
              placeholder="Reference response evidence or non-reachable runtime conditions…"
              className={TEXTAREA_CLASS}
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={activeModal === "manual_resolution"}
        onClose={resetAndClose}
        title="Assignment, SLA & manual resolution"
        description="Assign an owner, set due date, link remediation commit/PR, or approve manual resolution without waiting for a retest."
        footer={
          <>
            <Button variant="outline" onClick={resetAndClose}>
              Cancel
            </Button>
            <Button type="submit" form="manual-resolution-form" loading={busy}>
              Save governance update
            </Button>
          </>
        }
      >
        <form id="manual-resolution-form" onSubmit={handleManualResolutionSubmit} className="space-y-3.5">
          {localError && (
            <p className="text-[12.5px] text-status-critical-fg" role="alert">
              {localError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="finding-assignee" className="block text-[13px] font-medium text-ink-secondary">
                Assignee
              </label>
              <select
                id="finding-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={SELECT_CLASS}
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.email} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Remediation due date"
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="tabular-nums"
            />
          </div>

          <Input
            label="Git commit or pull request URL"
            type="url"
            placeholder="https://github.com/org/repo/pull/142"
            value={gitLink}
            onChange={(e) => setGitLink(e.target.value)}
            className="font-mono text-[12.5px]"
          />

          <label className="flex items-start gap-2.5 min-h-[44px] rounded-[6px] bg-code border border-subtle p-3 text-[13px] text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              checked={approveManualResolve}
              onChange={(e) => setApproveManualResolve(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-action"
            />
            <span>
              Mark finding as <strong>Resolved</strong> manually with documented sign-off
            </span>
          </label>

          {approveManualResolve && (
            <Input
              label="Sign-off actor"
              required
              placeholder="colleague@yourcompany.com"
              value={actor}
              onChange={(e) => setActor(e.target.value)}
            />
          )}

          <div className="space-y-1.5">
            <label htmlFor="manual-rationale" className="block text-[13px] font-medium text-ink-secondary">
              {approveManualResolve ? "Mandatory verification rationale" : "Notes (optional)"}
            </label>
            <textarea
              id="manual-rationale"
              rows={3}
              required={approveManualResolve}
              value={manualRationale}
              onChange={(e) => setManualRationale(e.target.value)}
              placeholder="Document manual verification evidence and rollout state…"
              className={TEXTAREA_CLASS}
            />
          </div>
        </form>
      </Modal>
    </>
  );
}
