"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, apiJson } from "@/lib/api-client";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type RecoveryState = "request" | "sent" | "reset" | "completed" | "expired";

function ForgotPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [step, setStep] = useState<RecoveryState>(token ? "reset" : "request");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");
  const [sentMessage, setSentMessage] = useState(
    "If an account exists for that email, a reset link has been sent."
  );

  useEffect(() => {
    setErr("");
    if (token) {
      setStep("reset");
    } else if (step === "reset") {
      setStep("request");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed.includes("@")) {
      setErr("Enter a valid work email address.");
      return;
    }

    setErr("");
    setSubmitting(true);
    try {
      const res = await apiJson<{ message?: string }>("/api/v1/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: trimmed }),
        skipAuthRedirect: true,
      });
      setSentMessage(
        res.message || "If an account exists for that email, a reset link has been sent."
      );
      setStep("sent");
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        const wait = error.retryAfterSeconds
          ? ` Try again in ${error.retryAfterSeconds}s.`
          : " Please wait a moment and try again.";
        setErr(`Too many recovery requests.${wait}`);
      } else if (error instanceof ApiError && error.status === 422) {
        setErr("Enter a valid email address.");
      } else if (error instanceof ApiError) {
        setErr(error.detail || "Unable to send recovery email right now.");
      } else {
        setErr("Unable to reach the recovery service. Please try again shortly.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!token || token.length < 16) {
      setErr("This recovery link is malformed or incomplete.");
      setStep("expired");
      return;
    }
    if (newPassword.length < 8) {
      setErr("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr("Passwords do not match.");
      return;
    }

    setErr("");
    setSubmitting(true);
    try {
      const res = await apiJson<{ reset?: boolean }>("/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password: newPassword }),
        skipAuthRedirect: true,
      });
      if (res.reset) {
        setNewPassword("");
        setConfirmPassword("");
        setStep("completed");
      } else {
        setErr("Recovery token could not be confirmed.");
        setStep("expired");
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        const wait = error.retryAfterSeconds
          ? ` Try again in ${error.retryAfterSeconds}s.`
          : " Please wait a moment and try again.";
        setErr(`Too many reset attempts.${wait}`);
      } else if (error instanceof ApiError && (error.status === 400 || error.status === 422)) {
        setErr(error.detail || "This recovery link is invalid, expired, or has already been used.");
        setStep("expired");
      } else if (error instanceof ApiError) {
        setErr(error.detail || "Unable to reset password right now.");
      } else {
        setErr("Unable to reach the recovery service. Please try again shortly.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleStartOver() {
    setErr("");
    setNewPassword("");
    setConfirmPassword("");
    setStep("request");
    if (token) {
      router.replace("/forgot-password");
    }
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
          <div className="pt-1 border-t border-subtle text-ink-secondary text-[12px]">
            {step === "completed"
              ? "Password updated and prior sessions revoked."
              : step === "reset"
                ? "Enter a new password to consume your single-use token."
                : step === "expired"
                  ? "Link was rejected, expired, or previously consumed."
                  : step === "sent"
                    ? "Non-enumerating dispatch completed."
                    : "Single-use hashed recovery tokens expire after 15 minutes."}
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
            id="recovery-email"
            name="email"
            label="Work email"
            type="email"
            autoComplete="email"
            value={email}
            error={err}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@yourcompany.com"
          />
          <Button type="submit" className="w-full" loading={submitting}>
            Send recovery link
          </Button>
          <p className="text-[12.5px] text-ink-muted">
            Enterprise SSO users must reset credentials via their identity provider.
          </p>
        </form>
      )}

      {step === "sent" && (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="section-label text-status-verified-fg">Request received</div>
          <h1 className="text-[22px] font-semibold text-ink-primary">Check your inbox</h1>
          <p className="text-[14px] text-ink-secondary leading-relaxed">
            {sentMessage} Recovery links expire in{" "}
            <span className="font-semibold text-ink-primary tabular-nums">15:00</span>.
          </p>
          <Button variant="outline" className="w-full" onClick={handleStartOver}>
            Use a different email
          </Button>
        </div>
      )}

      {step === "reset" && (
        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <h1 className="text-[22px] font-semibold text-ink-primary">Set a new password</h1>
            <p className="text-[14px] text-ink-secondary mt-1">
              Choose a strong passphrase (12+ characters recommended). All existing active sessions will be revoked.
            </p>
          </div>
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={email}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          <Input
            id="recovery-new-password"
            name="new_password"
            label="New password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            hint="Min 8 chars (12+ recommended) · Upper + lower · Number or symbol"
          />
          <Input
            id="recovery-confirm-password"
            name="confirm_password"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            error={err}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button type="submit" className="w-full" loading={submitting}>
            Update password
          </Button>
        </form>
      )}

      {step === "completed" && (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="section-label text-status-verified-fg">Password updated</div>
          <h1 className="text-[22px] font-semibold text-ink-primary">You can sign in now</h1>
          <p className="text-[14px] text-ink-secondary">
            Your password has been changed and all prior sessions were revoked for security.
          </p>
          <Link
            href="/login"
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold flex items-center justify-center hover:bg-action-hover transition-colors duration-quick"
          >
            Sign in with new password
          </Link>
        </div>
      )}

      {step === "expired" && (
        <div className="space-y-4">
          <div className="section-label text-status-critical-fg">Token expired or invalid</div>
          <h1 className="text-[22px] font-semibold text-ink-primary">Recovery link is no longer valid</h1>
          <p className="text-[14px] text-ink-secondary">
            {err || "Single-use recovery tokens expire after 15 minutes or immediately after use."}
          </p>
          <Button className="w-full" onClick={handleStartOver}>
            Request new recovery link
          </Button>
        </div>
      )}
    </AuthSplitShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthSplitShell
          previewTitle="Recovery Handshake"
          previewBadge="Single-Use · 15m TTL"
          previewContent={
            <div className="rounded-[6px] bg-code border border-subtle p-3.5 text-[12.5px] text-ink-secondary">
              Loading password recovery…
            </div>
          }
        >
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="section-label text-accent">Recovery</div>
            <h1 className="text-[22px] font-semibold text-ink-primary">Loading recovery form</h1>
          </div>
        </AuthSplitShell>
      }
    >
      <ForgotPasswordContent />
    </Suspense>
  );
}
