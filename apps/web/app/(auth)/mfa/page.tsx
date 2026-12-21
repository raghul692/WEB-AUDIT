"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { MFA_PREVIEW_FIXTURE } from "@/data/auth-preview";
import { copyTextSafe } from "@/lib/clipboard";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { PreviewBanner } from "@/components/preview-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";

type MfaView = "setup" | "codes" | "challenge";

const MFA_TAB_OPTIONS = [
  { value: "setup" as const, label: "Setup" },
  { value: "codes" as const, label: "Codes" },
  { value: "challenge" as const, label: "Challenge" },
];

export default function MfaSetupPage() {
  const router = useRouter();
  const [view, setView] = useState<MfaView>("setup");
  const [totpCode, setTotpCode] = useState("");
  const [challengeCode, setChallengeCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState<"idle" | "copied" | "error">("idle");
  const [copiedCodes, setCopiedCodes] = useState<"idle" | "copied" | "error">("idle");
  const [savedAck, setSavedAck] = useState(false);
  const [err, setErr] = useState("");
  const [challengeErr, setChallengeErr] = useState("");

  async function copySecret() {
    const res = await copyTextSafe(MFA_PREVIEW_FIXTURE.secretKey);
    setCopiedSecret(res.ok ? "copied" : "error");
    if (!res.ok) setErr(res.message);
    setTimeout(() => setCopiedSecret("idle"), 2000);
  }

  async function copyAllCodes() {
    const res = await copyTextSafe(MFA_PREVIEW_FIXTURE.recoveryCodes.join("\n"));
    setCopiedCodes(res.ok ? "copied" : "error");
    setTimeout(() => setCopiedCodes("idle"), 2000);
  }

  function handleVerifySetup(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(totpCode.trim())) {
      setErr("Enter a valid 6-digit TOTP verification code.");
      return;
    }
    setErr("");
    setView("codes");
  }

  function handleChallengeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(challengeCode.trim())) {
      setChallengeErr("Enter a valid 6-digit authenticator code to simulate preview sign-in.");
      return;
    }
    setChallengeErr("");
    router.push("/dashboard");
  }

  return (
    <AuthSplitShell
      previewTitle="Workspace MFA Policy"
      previewBadge="RFC 6238 · WebAuthn"
      previewContent={
        <div className="rounded-control bg-code border border-subtle p-3.5 text-xs text-ink-secondary space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Authenticator</span>
            <span className="text-ink-primary">RFC 6238 (30s window)</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Hardware keys</span>
            <span className="text-ink-primary">FIDO2 / Passkey</span>
          </div>
          <div className="pt-1 border-t border-subtle text-status-medium-fg">
            Backend MFA persistence is pending deployment on this server.
          </div>
        </div>
      }
    >
      <PreviewBanner message="Preview mode · MFA enrollment and recovery codes stay in this session until backend MFA persistence is connected." />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/dashboard/account"
          className="text-xs text-ink-secondary hover:text-ink-primary min-h-[44px] sm:min-h-[32px] inline-flex items-center"
        >
          ← Account Security
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-ink-muted uppercase tracking-wider">UI Preview State</span>
          <Tabs
            ariaLabel="UI Preview State for MFA setup"
            idPrefix="mfa-preview"
            options={MFA_TAB_OPTIONS}
            value={view}
            onChange={(next) => {
              setErr("");
              setChallengeErr("");
              setView(next);
            }}
          />
        </div>
      </div>

      {view === "setup" && (
        <form onSubmit={handleVerifySetup} className="space-y-4">
          <div>
            <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
              Set up two-factor authentication
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Sample preview key shown below. Enter any 6 digits to walk through the recovery-code step.
            </p>
          </div>

          <div className="rounded-inner bg-rail border border-subtle p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="section-label">Sample Base32 Key (Preview)</div>
              <div className="font-mono text-sm text-ink-primary mt-0.5">
                {MFA_PREVIEW_FIXTURE.secretKey.match(/.{1,4}/g)?.join(" ")}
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

          <Input
            label="Enter 6-digit verification code"
            value={totpCode}
            error={err}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder="123456"
            className="font-mono"
            maxLength={6}
            inputMode="numeric"
          />
          <Button type="submit" className="w-full">
            Validate code (preview)
          </Button>
        </form>
      )}

      {view === "codes" && (
        <div className="space-y-4">
          <div className="section-label text-accent">Preview Recovery Codes (Not Enrolled)</div>
          <div>
            <h1 className="text-xl font-semibold text-ink-primary">Save sample recovery codes</h1>
            <p className="text-sm text-ink-secondary mt-1">
              Preview only — real single-use recovery codes are generated server-side once MFA persistence is enabled.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {MFA_PREVIEW_FIXTURE.recoveryCodes.map((code, i) => (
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
            {copiedCodes === "copied" ? "Copied all sample codes" : copiedCodes === "error" ? "Copy failed — select manually" : "Copy all sample codes"}
          </Button>

          <label className="flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer min-h-[44px] sm:min-h-[32px] py-1">
            <input
              type="checkbox"
              checked={savedAck}
              onChange={(e) => setSavedAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-strong bg-code accent-[var(--action-primary)]"
            />
            <span>I acknowledge these preview codes are sample placeholders.</span>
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
      )}

      {view === "challenge" && (
        <form onSubmit={handleChallengeSubmit} className="space-y-4">
          <div>
            <h1 className="text-xl font-semibold text-ink-primary">Two-factor verification</h1>
            <p className="text-sm text-ink-secondary mt-1">
              Preview challenge screen — enter a 6-digit format code to test validation before navigation.
            </p>
          </div>
          <Button type="button" variant="outline" className="w-full" disabled>
            Passkey verification (Pending backend)
          </Button>
          <Input
            label="Authenticator code"
            value={challengeCode}
            error={challengeErr}
            onChange={(e) => setChallengeCode(e.target.value)}
            placeholder="000000"
            className="font-mono"
            maxLength={6}
            inputMode="numeric"
          />
          <Button type="submit" className="w-full">
            Verify &amp; continue (preview)
          </Button>
        </form>
      )}
    </AuthSplitShell>
  );
}
