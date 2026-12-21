"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";

type RecoveryState = "request" | "sent" | "reset" | "expired";
const RECOVERY_TABS = [
  { value: "request" as const, label: "Request" },
  { value: "sent" as const, label: "Sent" },
  { value: "reset" as const, label: "Reset" },
  { value: "expired" as const, label: "Expired" },
];

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<RecoveryState>("request");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [err, setErr] = useState("");

  function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes("@")) {
      setErr("Enter a valid work email address.");
      return;
    }
    setErr("");
    setStep("sent");
  }

  return (
    <AuthSplitShell
      previewTitle="Recovery Handshake"
      previewBadge="Single-Use · 15m TTL"
      previewContent={
        <div className="rounded-[6px] bg-code border border-subtle p-3.5 text-[12.5px] text-ink-secondary space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Token lifetime</span>
            <span className="text-ink-primary tabular-nums">15 minutes</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Session policy</span>
            <span className="text-ink-primary">Revoke all sessions on reset</span>
          </div>
          <div className="pt-1 border-t border-subtle text-status-medium-fg text-[12px]">
            Email dispatch service is not enabled on this server yet.
          </div>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/login"
          className="text-[13px] text-ink-secondary hover:text-ink-primary min-h-[44px] sm:min-h-[32px] inline-flex items-center"
        >
          Back to sign in
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-ink-muted uppercase tracking-wider">UI Preview State</span>
          <Tabs
            ariaLabel="UI Preview State for password recovery"
            idPrefix="recovery-preview"
            options={RECOVERY_TABS}
            value={step}
            onChange={setStep}
          />
        </div>
      </div>

      <div className="rounded-[6px] bg-rail border border-subtle border-l-2 border-l-status-medium-fg px-3 py-2 text-[12.5px] text-ink-secondary">
        Backend password-reset email dispatch is not yet enabled on this server. Previewing the 4 recovery states below.
      </div>

      {step === "request" && (
        <form onSubmit={handleRequest} className="space-y-4">
          <div>
            <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em]">
              Reset your password
            </h1>
            <p className="text-[14px] text-ink-secondary mt-1">
              Enter your work email and we will dispatch a single-use recovery link valid for 15 minutes.
            </p>
          </div>
          <Input
            label="Work email"
            type="email"
            autoComplete="email"
            value={email}
            error={err}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@yourcompany.com"
          />
          <Button type="submit" className="w-full">
            Send recovery link
          </Button>
          <p className="text-[12.5px] text-ink-muted">
            Enterprise SSO users must reset credentials via their identity provider.
          </p>
        </form>
      )}

      {step === "sent" && (
        <div className="space-y-4">
          <div className="section-label text-status-verified-fg">Recovery link dispatched</div>
          <h1 className="text-[22px] font-semibold text-ink-primary">Check your inbox</h1>
          <p className="text-[14px] text-ink-secondary leading-relaxed">
            If an account exists for{" "}
            <span className="font-mono text-ink-primary">{email || "you@yourcompany.com"}</span>, a
            recovery link has been sent. It expires in{" "}
            <span className="font-semibold text-ink-primary tabular-nums">15:00</span>.
          </p>
          <Button variant="outline" className="w-full" onClick={() => setStep("reset")}>
            Preview recovery link screen
          </Button>
        </div>
      )}

      {step === "reset" && (
        <div className="space-y-4">
          <div>
            <h1 className="text-[22px] font-semibold text-ink-primary">Set a new password</h1>
            <p className="text-[14px] text-ink-secondary mt-1">
              Choose a strong passphrase with at least 12 characters. All other active sessions will be revoked.
            </p>
          </div>
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            hint="12+ chars · Upper + lower · Number or symbol"
          />
          <Link
            href="/login"
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold flex items-center justify-center hover:bg-action-hover transition-colors duration-quick"
          >
            Update password &amp; sign in
          </Link>
        </div>
      )}

      {step === "expired" && (
        <div className="space-y-4">
          <div className="section-label text-status-critical-fg">Token expired or used</div>
          <h1 className="text-[22px] font-semibold text-ink-primary">Recovery link is no longer valid</h1>
          <p className="text-[14px] text-ink-secondary">
            Single-use recovery tokens expire after 15 minutes or immediately after use.
          </p>
          <Button className="w-full" onClick={() => setStep("request")}>
            Request new recovery link
          </Button>
        </div>
      )}
    </AuthSplitShell>
  );
}
