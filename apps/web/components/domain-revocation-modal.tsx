"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { PreviewBanner } from "@/components/preview-banner";

export interface DomainRevocationModalProps {
  readonly open: boolean;
  readonly domain: string;
  readonly onClose: () => void;
}

export function DomainRevocationModal({ open, domain, onClose }: DomainRevocationModalProps) {
  const [confirmText, setConfirmText] = useState("");
  const [previewRevoked, setPreviewRevoked] = useState(false);

  const canConfirm = confirmText.trim().toLowerCase() === domain.trim().toLowerCase();

  function handlePreviewRevoke() {
    if (!canConfirm) return;
    setPreviewRevoked(true);
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        setConfirmText("");
        setPreviewRevoked(false);
        onClose();
      }}
      title="Revoke domain ownership proof"
      description={`Revoking verification for ${domain} automatically cancels queued and active deep scans on this origin.`}
      footer={
        previewRevoked ? (
          <Button onClick={onClose}>Close preview</Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={!canConfirm} onClick={handlePreviewRevoke}>
              Simulate revocation (Preview)
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3.5 text-sm text-ink-secondary leading-relaxed">
        <PreviewBanner message="Preview mode · server-side domain proof revocation is pending backend deployment. Use this flow to inspect the auto-cancel impact." />

        {previewRevoked ? (
          <div role="status" className="rounded-control bg-status-verified-bg border border-status-verified-border px-3.5 py-3 text-xs text-status-verified-fg space-y-1">
            <div className="font-semibold">Simulated revocation impact</div>
            <p>
              1 active Deep Audit and 2 queued scans for <span className="font-mono">{domain}</span> would be transitioned to <span className="font-mono">cancelled (scope_revoked)</span>. Existing frozen PDFs remain archived.
            </p>
          </div>
        ) : (
          <>
            <ul className="list-disc pl-5 text-xs space-y-1">
              <li>Queued &amp; running Deep Audits on <span className="font-mono text-ink-primary">{domain}</span> are auto-cancelled with stop reason <span className="font-mono">scope_revoked</span>.</li>
              <li>Past scan records, evidence artifacts, and frozen reports stay preserved in workspace storage.</li>
              <li>Remove the DNS TXT record at your registrar immediately if revoking real access.</li>
            </ul>

            <div className="space-y-1.5">
              <label htmlFor="revoke-domain-confirm" className="block text-xs font-medium text-ink-secondary">
                Type <span className="font-mono text-ink-primary">{domain}</span> to preview auto-cancel impact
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
