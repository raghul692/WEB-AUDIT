"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, MailWarning } from "lucide-react";
import { ApiError, apiJson } from "@/lib/api-client";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { AuthCardSkeleton } from "@/components/ui/skeleton";

type VerifyState = "pending" | "checking" | "verified" | "already_verified" | "expired";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();
  const attemptedTokenRef = useRef<string | null>(null);

  const [state, setState] = useState<VerifyState>(token ? "checking" : "pending");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string>("");
  const [resendError, setResendError] = useState<string>("");

  useEffect(() => {
    if (!token) {
      setState("pending");
      return;
    }
    if (attemptedTokenRef.current === token) {
      return;
    }
    attemptedTokenRef.current = token;

    let cancelled = false;
    setState("checking");
    setErrorMessage("");

    apiJson<{ verified: boolean }>("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
      skipAuthRedirect: true,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.verified) {
          setState("verified");
        } else {
          setErrorMessage("Verification token could not be confirmed.");
          setState("expired");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 422) {
          setErrorMessage("This verification link is malformed or incomplete.");
        } else if (err instanceof ApiError) {
          setErrorMessage(err.detail || "This verification link is invalid, expired, or has already been used.");
        } else {
          setErrorMessage("Unable to reach the verification service. Please try again shortly.");
        }
        setState("expired");
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleResend() {
    setResending(true);
    setResendMessage("");
    setResendError("");
    try {
      const res = await apiJson<{ verified: boolean; sent: boolean }>("/api/v1/auth/resend-verification", {
        method: "POST",
        skipAuthRedirect: true,
      });
      if (res.verified) {
        setState("already_verified");
        return;
      }
      if (res.sent) {
        setResendMessage("A fresh verification link has been sent to your inbox.");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setResendError("Sign in to request a new verification email.");
      } else if (err instanceof ApiError) {
        setResendError(err.detail || "Failed to resend verification email.");
      } else {
        setResendError("Unable to reach the server. Please try again shortly.");
      }
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthSplitShell statusBadge="Verification Handshake · 24h TTL">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/login"
          className="text-xs text-ink-secondary hover:text-ink-primary min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign in</span>
        </Link>
      </div>

      {state === "checking" && (
        <div className="space-y-3" role="status" aria-live="polite">
          <div className="w-28 h-1.5 rounded-full skeleton-bar" aria-hidden="true" />
          <h1 className="font-display text-xl font-semibold text-ink-primary">
            Validating verification link
          </h1>
          <p className="text-sm text-ink-secondary">
            Checking your single-use verification token and binding your confirmed email to your account.
          </p>
        </div>
      )}

      {(state === "verified" || state === "already_verified") && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-verified-fg">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            {state === "already_verified" ? "Already verified" : "Email verified"}
          </div>
          <h1 className="text-xl font-semibold text-ink-primary">Work email confirmed</h1>
          <p className="text-sm text-ink-secondary">
            {state === "already_verified"
              ? "Your email address is already verified. You can continue to your workspace."
              : "Your email address has been verified successfully. Continue to your dashboard to start auditing."}
          </p>
          <div className="flex flex-col gap-2">
            <Link
              href="/dashboard"
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-control bg-action text-action-ink text-sm font-semibold flex items-center justify-center hover:bg-action-hover transition-colors duration-quick"
            >
              Continue to Dashboard
            </Link>
            <Link
              href="/login"
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-control border border-strong text-sm font-medium text-ink-primary flex items-center justify-center hover:bg-interactive transition-colors duration-quick"
            >
              Sign in
            </Link>
          </div>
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
            No verification token was provided in this link. Open the email sent to your work inbox within 24 hours, or request a fresh link below while signed in.
          </p>
          {resendMessage && (
            <div
              role="status"
              className="rounded-md bg-status-verified-bg border border-status-verified-border px-3 py-2 text-xs text-status-verified-fg"
            >
              {resendMessage}
            </div>
          )}
          {resendError && (
            <div
              role="alert"
              className="rounded-md bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
            >
              {resendError}
            </div>
          )}
          <Button variant="outline" className="w-full" loading={resending} onClick={handleResend}>
            Resend verification email
          </Button>
        </div>
      )}

      {state === "expired" && (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-critical-fg">
            <MailWarning className="w-4 h-4" aria-hidden="true" />
            Invalid or expired link
          </div>
          <h1 className="text-xl font-semibold text-ink-primary">Verification link could not be used</h1>
          <p className="text-sm text-ink-secondary">
            {errorMessage || "This link may be invalid, expired, or already used. If your email is not yet confirmed, sign in and request a fresh single-use link."}
          </p>
          {resendMessage && (
            <div
              role="status"
              className="rounded-md bg-status-verified-bg border border-status-verified-border px-3 py-2 text-xs text-status-verified-fg"
            >
              {resendMessage}
            </div>
          )}
          {resendError && (
            <div
              role="alert"
              className="rounded-md bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
            >
              {resendError}
            </div>
          )}
          <Button className="w-full" loading={resending} onClick={handleResend}>
            Resend verification email
          </Button>
        </div>
      )}
    </AuthSplitShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
