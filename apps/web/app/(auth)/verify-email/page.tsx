"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, MailWarning } from "lucide-react";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { PreviewBanner } from "@/components/preview-banner";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";

type VerifyState = "pending" | "checking" | "verified" | "expired";
const VERIFY_TABS = [
  { value: "pending" as const, label: "Pending" },
  { value: "checking" as const, label: "Checking" },
  { value: "verified" as const, label: "Verified" },
  { value: "expired" as const, label: "Expired" },
];

export default function VerifyEmailPage() {
  // Default to honest neutral "pending" state — never show confirmed before token validation.
  const [state, setState] = useState<VerifyState>("pending");

  return (
    <AuthSplitShell
      previewTitle="Verification Handshake"
      previewBadge="HMAC-SHA256 Signed"
      previewContent={
        <div className="rounded-control bg-code border border-subtle p-3.5 text-xs text-ink-secondary space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Token lifetime</span>
            <span className="text-ink-primary tabular-nums">24 hours</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Replay guard</span>
            <span className="text-ink-primary">Single-use nonce</span>
          </div>
          <div className="pt-1 border-t border-subtle text-status-medium-fg">
            Email verification endpoint is pending deployment on this server.
          </div>
        </div>
      }
    >
      <PreviewBanner message="Preview mode · email verification token validation stays local until backend dispatch is connected." />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/login"
          className="text-xs text-ink-secondary hover:text-ink-primary min-h-[44px] sm:min-h-[32px] inline-flex items-center"
        >
          ← Sign in
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-ink-muted uppercase tracking-wider">UI Preview State</span>
          <Tabs
            ariaLabel="UI Preview State for email verification"
            idPrefix="verify-preview"
            options={VERIFY_TABS}
            value={state}
            onChange={setState}
          />
        </div>
      </div>

      {state === "checking" && (
        <div className="space-y-3">
          <div className="section-label text-accent">Verifying token (Preview)</div>
          <h1 className="text-xl font-semibold text-ink-primary">Validating verification link</h1>
          <p className="text-sm text-ink-secondary">
            Checking cryptographic signature and binding your verified email to your workspace.
          </p>
        </div>
      )}

      {state === "verified" && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-verified-fg">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            Email Verified (UI Preview)
          </div>
          <h1 className="text-xl font-semibold text-ink-primary">Work email confirmed</h1>
          <p className="text-sm text-ink-secondary">
            Sample confirmation state. Once connected to backend mail verification, continue to onboarding.
          </p>
          <Link
            href="/onboarding"
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-control bg-action text-action-ink text-sm font-semibold flex items-center justify-center hover:bg-action-hover transition-colors duration-quick"
          >
            Continue to Onboarding
          </Link>
        </div>
      )}

      {state === "pending" && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-medium-fg">
            <Clock className="w-4 h-4" aria-hidden="true" />
            Awaiting verification token
          </div>
          <h1 className="text-xl font-semibold text-ink-primary">Verify your work email</h1>
          <p className="text-sm text-ink-secondary">
            No verification token was provided in this link. Open the email sent to your work inbox within 24 hours to complete verification.
          </p>
          <Button variant="outline" className="w-full" onClick={() => setState("checking")}>
            Preview token check state
          </Button>
        </div>
      )}

      {state === "expired" && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-critical-fg">
            <MailWarning className="w-4 h-4" aria-hidden="true" />
            Token expired
          </div>
          <h1 className="text-xl font-semibold text-ink-primary">Verification link expired</h1>
          <p className="text-sm text-ink-secondary">
            Request a fresh single-use verification link to confirm workspace ownership.
          </p>
          <Button className="w-full" onClick={() => setState("pending")}>
            Return to pending state
          </Button>
        </div>
      )}
    </AuthSplitShell>
  );
}
