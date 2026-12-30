"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export interface DangerZoneModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description: string;
  readonly warningPoints: readonly string[];
  readonly confirmationToken: string;
  readonly actionLabel: string;
  readonly requireMfaCode?: boolean;
  readonly loading?: boolean;
  readonly error?: string;
  readonly onConfirm: (payload: { confirmation: string; mfaCode?: string }) => Promise<void>;
}

export function DangerZoneModal({
  open,
  onClose,
  title,
  description,
  warningPoints,
  confirmationToken,
  actionLabel,
  requireMfaCode = false,
  loading = false,
  error,
  onConfirm,
}: DangerZoneModalProps) {
  const [typedText, setTypedText] = useState("");
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    if (!open) {
      setTypedText("");
      setMfaCode("");
    }
  }, [open]);

  const tokenMatches = typedText.trim() === confirmationToken;
  const mfaSatisfied = !requireMfaCode || mfaCode.trim().length >= 6;
  const canSubmit = tokenMatches && mfaSatisfied && !loading;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    await onConfirm({
      confirmation: typedText.trim(),
      mfaCode: requireMfaCode ? mfaCode.trim() : undefined,
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      disableBackdropClose={loading}
      disableEscape={loading}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="danger-zone-confirm-form"
            variant="destructive"
            loading={loading}
            disabled={!canSubmit}
          >
            {actionLabel}
          </Button>
        </>
      }
    >
      <form id="danger-zone-confirm-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-[6px] border border-status-critical-border bg-status-critical-bg/60 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-status-critical-fg">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Irreversible operational impact</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-[12.5px] text-ink-secondary">
            {warningPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>

        <Input
          label={`Type "${confirmationToken}" to confirm`}
          value={typedText}
          onChange={(e) => setTypedText(e.target.value)}
          placeholder={confirmationToken}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />

        {requireMfaCode && (
          <Input
            label="Authenticator MFA code"
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value)}
            placeholder="6-digit TOTP or recovery code"
            autoComplete="one-time-code"
            className="font-mono"
          />
        )}

        {error && (
          <p role="alert" className="text-[12.5px] text-status-critical-fg font-medium">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
