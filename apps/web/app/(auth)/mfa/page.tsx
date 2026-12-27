"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, Copy, RefreshCw, ShieldCheck, ShieldOff } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { copyTextSafe } from "@/lib/clipboard";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface MeMfaInfo {
  id: string;
  email: string;
  mfa_enabled: boolean;
}

interface EnrollResponse {
  secret: string;
  otpauth_uri: string;
  verified: boolean;
}

interface VerifyResponse {
  mfa_enabled: boolean;
  recovery_codes: string[];
}

export default function MfaSetupPage() {
  const [me, setMe] = useState<MeMfaInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [disabling, setDisabling] = useState(false);

  const [enrollData, setEnrollData] = useState<EnrollResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [savedAck, setSavedAck] = useState(false);

  const [totpCode, setTotpCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState<"idle" | "copied" | "error">("idle");
  const [copiedCodes, setCopiedCodes] = useState<"idle" | "copied" | "error">("idle");
  const [err, setErr] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const profile = await apiJson<MeMfaInfo>("/api/v1/auth/me");
      setMe(profile);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load MFA account status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function handleStartEnroll() {
    setEnrolling(true);
    setErr("");
    setStatusMsg("");
    try {
      const res = await apiJson<EnrollResponse>("/api/v1/auth/mfa/enroll", {
        method: "POST",
      });
      setEnrollData(res);
      setRecoveryCodes(null);
      setTotpCode("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to start MFA enrollment.");
    } finally {
      setEnrolling(false);
    }
  }

  async function handleVerifyEnroll(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = totpCode.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setErr("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setVerifying(true);
    setErr("");
    try {
      const res = await apiJson<VerifyResponse>("/api/v1/auth/mfa/verify", {
        method: "POST",
        body: JSON.stringify({ code: cleaned }),
      });
      setRecoveryCodes(res.recovery_codes || []);
      setEnrollData(null);
      setSavedAck(false);
      setMe((prev) => (prev ? { ...prev, mfa_enabled: true } : prev));
      setStatusMsg("Two-factor authentication enabled. Save your single-use recovery codes below.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Verification failed. Check your authenticator clock and code.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleDisableMfa(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = disableCode.trim();
    if (cleaned.length < 6) {
      setErr("Enter a valid 6-digit TOTP code or recovery code to disable MFA.");
      return;
    }
    setDisabling(true);
    setErr("");
    setStatusMsg("");
    try {
      await apiJson("/api/v1/auth/mfa", {
        method: "DELETE",
        body: JSON.stringify({ code: cleaned }),
      });
      setDisableCode("");
      setRecoveryCodes(null);
      setEnrollData(null);
      setMe((prev) => (prev ? { ...prev, mfa_enabled: false } : prev));
      setStatusMsg("Two-factor authentication has been disabled for your account.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to disable MFA.");
    } finally {
      setDisabling(false);
    }
  }

  async function copySecret() {
    if (!enrollData?.secret) return;
    const res = await copyTextSafe(enrollData.secret);
    setCopiedSecret(res.ok ? "copied" : "error");
    if (!res.ok) setErr(res.message);
    setTimeout(() => setCopiedSecret("idle"), 2000);
  }

  async function copyAllCodes() {
    if (!recoveryCodes?.length) return;
    const res = await copyTextSafe(recoveryCodes.join("\n"));
    setCopiedCodes(res.ok ? "copied" : "error");
    setTimeout(() => setCopiedCodes("idle"), 2000);
  }

  return (
    <AuthSplitShell
      previewTitle="Two-Factor Security"
      previewBadge="RFC 6238 TOTP"
      previewContent={
        <div className="rounded-control bg-code border border-subtle p-3.5 text-xs text-ink-secondary space-y-2">
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Authenticator standard</span>
            <span className="text-ink-primary">RFC 6238 (30s window)</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Secret custody</span>
            <span className="text-ink-primary">Encrypted at rest</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Recovery codes</span>
            <span className="text-ink-primary">8 single-use hashed codes</span>
          </div>
          <div className="pt-1.5 border-t border-subtle text-status-verified-fg">
            Status: {loading ? "Checking…" : me?.mfa_enabled ? "Enabled on account" : "Not enrolled"}
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/dashboard/account"
          className="text-xs text-ink-secondary hover:text-ink-primary min-h-[44px] sm:min-h-[32px] inline-flex items-center"
        >
          ← Account Security
        </Link>
        {me && (
          <span
            className={`px-2 py-0.5 rounded-tag border text-[11px] font-medium ${
              me.mfa_enabled
                ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                : "bg-elevated border-subtle text-ink-muted"
            }`}
          >
            {me.mfa_enabled ? "MFA Enabled" : "MFA Disabled"}
          </span>
        )}
      </div>

      {err && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-xs text-status-critical-fg flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{err}</span>
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadProfile()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-xs text-status-verified-fg"
        >
          {statusMsg}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-sm text-ink-muted">Loading MFA status…</div>
      ) : recoveryCodes ? (
        <div className="space-y-4">
          <div className="section-label text-status-verified-fg">Single-Use Recovery Codes</div>
          <div>
            <h1 className="text-xl font-semibold text-ink-primary">Save your recovery codes</h1>
            <p className="text-sm text-ink-secondary mt-1">
              Each code works once if you lose access to your authenticator app. Store them securely now — they will not be shown again.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {recoveryCodes.map((code, i) => (
              <div
                key={code}
                className="rounded-control bg-code border border-subtle px-3 py-2 text-xs flex items-center justify-between"
              >
                <span className="text-ink-muted tabular-nums">0{i + 1}</span>
                <span className="font-mono text-ink-primary">{code}</span>
              </div>
            ))}
          </div>

          <Button type="button" variant="outline" size="sm" onClick={copyAllCodes} className="w-full">
            {copiedCodes === "copied"
              ? "Copied recovery codes"
              : copiedCodes === "error"
              ? "Copy failed — select manually"
              : "Copy all recovery codes"}
          </Button>

          <label className="flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer min-h-[44px] sm:min-h-[32px] py-1">
            <input
              type="checkbox"
              checked={savedAck}
              onChange={(e) => setSavedAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-strong bg-code accent-[var(--action-primary)]"
            />
            <span>I have stored these recovery codes in a secure location.</span>
          </label>

          <Link
            href="/dashboard/account"
            aria-disabled={!savedAck}
            tabIndex={savedAck ? undefined : -1}
            className={`w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-control text-sm font-semibold flex items-center justify-center transition-colors duration-quick ${
              savedAck
                ? "bg-action text-action-ink hover:bg-action-hover"
                : "bg-interactive text-ink-muted pointer-events-none"
            }`}
          >
            Return to Account Security
          </Link>
        </div>
      ) : enrollData ? (
        <form onSubmit={handleVerifyEnroll} className="space-y-4">
          <div>
            <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
              Configure authenticator app
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Add this Base32 secret key to your authenticator app (1Password, Bitwarden, Google Authenticator), then enter the 6-digit code.
            </p>
          </div>

          <div className="rounded-inner bg-rail border border-subtle p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="section-label">Base32 Secret Key</div>
              <div className="font-mono text-sm text-ink-primary mt-0.5 break-all">
                {enrollData.secret.match(/.{1,4}/g)?.join(" ") || enrollData.secret}
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={copySecret}>
              {copiedSecret === "copied" ? (
                <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedSecret === "copied" ? "Copied" : copiedSecret === "error" ? "Copy failed" : "Copy"}</span>
            </Button>
          </div>

          <div className="rounded-control bg-code border border-subtle p-3 text-xs space-y-1">
            <div className="text-ink-muted">Provisioning URI (otpauth)</div>
            <code className="block font-mono text-[11px] text-ink-secondary break-all select-all">
              {enrollData.otpauth_uri}
            </code>
          </div>

          <Input
            label="Enter 6-digit verification code"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder="123456"
            className="font-mono"
            maxLength={6}
            inputMode="numeric"
            required
          />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEnrollData(null);
                setTotpCode("");
              }}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1" loading={verifying}>
              Verify &amp; enable MFA
            </Button>
          </div>
        </form>
      ) : me?.mfa_enabled ? (
        <form onSubmit={handleDisableMfa} className="space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-status-verified-fg shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-semibold text-ink-primary">Two-factor authentication is active</h1>
              <p className="text-sm text-ink-secondary mt-1">
                Your account ({me.email}) requires a TOTP verification code when signing in.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-subtle space-y-3">
            <div className="text-xs font-medium text-ink-secondary">
              To rotate your authenticator secret, start a new enrollment:
            </div>
            <Button type="button" variant="outline" onClick={() => void handleStartEnroll()} loading={enrolling}>
              Rotate TOTP secret
            </Button>
          </div>

          <div className="pt-3 border-t border-subtle space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-status-critical-fg">
              <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Disable two-factor authentication</span>
            </div>
            <Input
              label="Confirm with current 6-digit TOTP or recovery code"
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              placeholder="000000 or XXXX-XXXX"
              className="font-mono"
              maxLength={16}
            />
            <Button type="submit" variant="destructive" loading={disabling} className="w-full">
              Disable MFA
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div>
            <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
              Set up two-factor authentication
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Protect {me?.email || "your account"} with time-based one-time passwords (TOTP) and single-use recovery codes.
            </p>
          </div>
          <Button
            type="button"
            className="w-full"
            loading={enrolling}
            onClick={() => void handleStartEnroll()}
          >
            Generate TOTP Secret &amp; Enroll
          </Button>
        </div>
      )}
    </AuthSplitShell>
  );
}
