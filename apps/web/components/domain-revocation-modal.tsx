"use client";

import React, { useState } from "react";
import { apiJson } from "@/lib/api-client";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

export interface DomainRevocationModalProps {
  readonly open: boolean;
  readonly targetId?: string;
  readonly domain: string;
  readonly onClose: () => void;
  readonly onRevoked?: () => void;
}

interface RevokeResponse {
  revoked: boolean;
  target_id: string;
  verified: boolean;
  stop_reason: string;
  cancelled_scan_ids: string[];
}

export function DomainRevocationModal({
  open,
  targetId,
  domain,
  onClose,
  onRevoked,
}: DomainRevocationModalProps) {
  const [confirmText, setConfirmText] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [result, setResult] = useState<RevokeResponse | null>(null);
  const [err, setErr] = useState("");

  const canConfirm =
    Boolean(targetId) &&
    confirmText.trim().toLowerCase() === domain.trim().toLowerCase() &&
    !revoking;

  function handleClose() {
    setConfirmText("");
    setResult(null);
    setErr("");
    onClose();
  }

  async function handleConfirmRevoke() {
    if (!canConfirm || !targetId) return;
    setRevoking(true);
    setErr("");
    try {
      const res = await apiJson<RevokeResponse>(`/api/v1/targets/${targetId}/verification`, {
        method: "DELETE",
      });
      setResult(res);
      onRevoked?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to revoke domain ownership verification.");
    } finally {
      setRevoking(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Revoke domain ownership proof"
      description={`Revoking verification for ${domain} automatically cancels queued and active deep scans on this origin.`}
      footer={
        result ? (
          <Button onClick={handleClose}>Done</Button>
        ) : (
          <>
            <Button variant="outline" onClick={handleClose} disabled={revoking}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!canConfirm}
              loading={revoking}
              onClick={() => void handleConfirmRevoke()}
            >
              Revoke verification
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3.5 text-sm text-ink-secondary leading-relaxed">
        {err && (
          <div
            role="alert"
            className="rounded-control bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-xs text-status-critical-fg"
          >
            {err}
          </div>
        )}

        {result ? (
          <div
            role="status"
            className="rounded-control bg-status-verified-bg border border-status-verified-border px-3.5 py-3 text-xs text-status-verified-fg space-y-1"
          >
            <div className="font-semibold">Domain ownership proof revoked</div>
            <p>
              Verification for <span className="font-mono">{domain}</span> is now disabled.{" "}
              {result.cancelled_scan_ids.length > 0
                ? `${result.cancelled_scan_ids.length} active or queued deep scan(s) were cancelled (${result.stop_reason}).`
                : "No active deep scans needed cancellation."}
            </p>
          </div>
        ) : (
          <>
            <ul className="list-disc pl-5 text-xs space-y-1">
              <li>
                Queued &amp; running Deep Audits on{" "}
                <span className="font-mono text-ink-primary">{domain}</span> are auto-cancelled with
                stop reason <span className="font-mono">scope_revoked</span>.
              </li>
              <li>
                Past scan records, evidence artifacts, and frozen reports stay preserved in workspace
                storage.
              </li>
              <li>Remove the DNS TXT record at your registrar immediately if revoking real access.</li>
            </ul>

            <div className="space-y-1.5">
              <label
                htmlFor="revoke-domain-confirm"
                className="block text-xs font-medium text-ink-secondary"
              >
                Type <span className="font-mono text-ink-primary">{domain}</span> to confirm
              </label>
              <input
                id="revoke-domain-confirm"
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={domain}
                className="w-full h-9 px-3 rounded-control bg-code border border-strong text-xs font-mono text-ink-primary focus:border-focus"
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
