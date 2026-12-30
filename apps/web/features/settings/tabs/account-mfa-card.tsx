"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copyTextSafe } from "@/lib/clipboard";
import { SettingCard } from "../components/setting-card";
import {
  disableMfaEnrollment,
  startMfaEnrollment,
  verifyMfaEnrollment,
  type MfaEnrollmentStart,
} from "../settings-api";

export interface AccountMfaCardProps {
  readonly mfaEnabled: boolean;
  readonly highlighted?: boolean;
  readonly onMfaStatusChange: (enabled: boolean) => void;
  readonly onNotify: (tone: "success" | "error" | "info", message: string) => void;
}

export function AccountMfaCard({
  mfaEnabled,
  highlighted = false,
  onMfaStatusChange,
  onNotify,
}: AccountMfaCardProps) {
  const [setupData, setSetupData] = useState<MfaEnrollmentStart | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [verifyCode, setVerifyCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);

  async function handleStartEnrollment() {
    setBusy(true);
    try {
      const data = await startMfaEnrollment();
      setSetupData(data);
      setRecoveryCodes([]);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Failed to initialize 2FA enrollment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyEnrollment(e: React.FormEvent) {
    e.preventDefault();
    if (verifyCode.trim().length < 6) return;
    setBusy(true);
    try {
      const res = await verifyMfaEnrollment(verifyCode.trim());
      onMfaStatusChange(res.mfa_enabled);
      setRecoveryCodes(res.recovery_codes ?? []);
      setSetupData(null);
      setVerifyCode("");
      onNotify("success", "Two-factor authentication enabled. Store your recovery codes safely.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Invalid authenticator code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableMfa(e: React.FormEvent) {
    e.preventDefault();
    if (disableCode.trim().length < 6) return;
    setBusy(true);
    try {
      const res = await disableMfaEnrollment(disableCode.trim());
      onMfaStatusChange(res.mfa_enabled);
      setDisableCode("");
      setShowDisableForm(false);
      onNotify("info", "Two-factor authentication disabled.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Verification code rejected.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopySecret() {
    if (!setupData) return;
    const res = await copyTextSafe(setupData.secret);
    if (!res.ok) {
      onNotify("error", res.message);
      return;
    }
    setCopiedUri(true);
    window.setTimeout(() => setCopiedUri(false), 2000);
  }

  return (
    <SettingCard
      id="setting-account-mfa"
      title="Two-Factor Authentication (2FA)"
      description="Protect sign-in and destructive workspace actions with an RFC 6238 TOTP authenticator app."
      highlighted={highlighted}
      headerAction={
        <Badge tone={mfaEnabled ? "verified" : "neutral"}>
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          {mfaEnabled ? "TOTP Active" : "Not Enrolled"}
        </Badge>
      }
    >
      {!mfaEnabled && !setupData && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-ink-secondary">
            Add 1Password, Google Authenticator, or YubiKey TOTP verification to your account.
          </p>
          <Button type="button" size="sm" loading={busy} onClick={() => void handleStartEnrollment()}>
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            Set up 2FA
          </Button>
        </div>
      )}

      {setupData && (
        <form onSubmit={handleVerifyEnrollment} className="space-y-4">
          <div className="rounded-[6px] border border-strong bg-code p-3.5 space-y-2">
            <div className="text-[12px] font-medium text-ink-secondary">
              1. Add this setup key to your authenticator app
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-[13px] text-accent break-all">
                {setupData.secret}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleCopySecret()}>
                {copiedUri ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                {copiedUri ? "Copied" : "Copy key"}
              </Button>
            </div>
            <p className="text-[11.5px] font-mono text-ink-muted break-all">
              {setupData.otpauth_uri}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <Input
              label="2. Enter 6-digit verification code"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="font-mono"
            />
            <div className="flex items-center gap-2 shrink-0">
              <Button type="button" variant="ghost" size="sm" onClick={() => setSetupData(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={busy} disabled={verifyCode.trim().length < 6}>
                Verify &amp; Enable
              </Button>
            </div>
          </div>
        </form>
      )}

      {recoveryCodes.length > 0 && (
        <div className="rounded-[6px] border border-status-high-border bg-status-high-bg/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-status-high-fg">
              Single-use recovery codes (shown once)
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                const res = await copyTextSafe(recoveryCodes.join("\n"));
                onNotify(res.ok ? "success" : "error", res.ok ? "Recovery codes copied." : res.message);
              }}
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy all
            </Button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[12px] text-ink-primary">
            {recoveryCodes.map((code) => (
              <span key={code} className="rounded-[4px] bg-code border border-subtle px-2 py-1 text-center">
                {code}
              </span>
            ))}
          </div>
        </div>
      )}

      {mfaEnabled && !showDisableForm && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-ink-secondary">
            TOTP step-up verification is required for workspace deletion and credential rotation.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => setShowDisableForm(true)}>
            Disable 2FA
          </Button>
        </div>
      )}

      {mfaEnabled && showDisableForm && (
        <form onSubmit={handleDisableMfa} className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
          <Input
            label="Confirm active TOTP or recovery code"
            value={disableCode}
            onChange={(e) => setDisableCode(e.target.value)}
            placeholder="6-digit code"
            className="font-mono"
          />
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowDisableForm(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" size="sm" loading={busy}>
              Confirm Disable
            </Button>
          </div>
        </form>
      )}
    </SettingCard>
  );
}
