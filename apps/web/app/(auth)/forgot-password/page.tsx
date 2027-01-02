"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, KeyRound, MailCheck } from "lucide-react";
import { ApiError, apiJson } from "@/lib/api-client";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordStrengthMeter } from "@/components/ui/password-strength";
import { AuthCardSkeleton } from "@/components/ui/skeleton";

type RecoveryState = "request" | "sent" | "reset" | "completed" | "expired";

const RECOVERY_STAGES = [
  { id: "request", num: "01", label: "Request" },
  { id: "sent", num: "02", label: "Dispatch" },
  { id: "reset", num: "03", label: "Set password" },
] as const;

function activeStageIndex(step: RecoveryState): number {
  if (step === "request") return 0;
  if (step === "sent") return 1;
  return 2;
}

function RecoveryStageBar({ step }: { readonly step: RecoveryState }) {
  const activeIdx = activeStageIndex(step);
  return (
    <nav aria-label="Recovery progress" className="grid grid-cols-3 gap-1.5">
      {RECOVERY_STAGES.map((stage, idx) => {
        const done = step === "completed" || idx < activeIdx;
        const current = idx === activeIdx && step !== "completed";
        return (
          <div
            key={stage.id}
            className={`px-2.5 py-1.5 rounded-[6px] border text-[11px] font-medium flex items-center gap-1.5 tabular-nums ${
              done
                ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                : current
                  ? "bg-accent-soft border-accent-border text-accent"
                  : "bg-code border-subtle text-ink-muted"
            }`}
          >
            <span className="font-mono">{stage.num}</span>
            <span className="truncate">{stage.label}</span>
          </div>
        );
      })}
    </nav>
  );
}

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
    <AuthSplitShell statusBadge="Single-use token · 15m TTL">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/login"
          className="text-[13px] text-ink-secondary hover:text-ink-primary min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to sign in</span>
        </Link>
      </div>

      <RecoveryStageBar step={step} />

      {step === "request" && (
        <form onSubmit={handleRequest} className="space-y-4">
          <div>
            <h1 className="font-display text-[23px] font-semibold text-ink-primary tracking-[-0.025em]">
              Reset your password
            </h1>
            <p className="text-[13.5px] text-ink-secondary mt-1">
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
          <Button type="submit" className="w-full h-10" loading={submitting}>
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Send recovery link</span>
          </Button>
          <p className="text-[12px] text-ink-muted leading-relaxed">
            Enterprise Google SSO users manage credentials directly through their identity provider.
          </p>
        </form>
      )}

      {step === "sent" && (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-verified-fg">
            <MailCheck className="w-4 h-4" aria-hidden="true" />
            <span>Request received</span>
          </div>
          <h1 className="font-display text-[22px] font-semibold text-ink-primary">Check your inbox</h1>
          <p className="text-[13.5px] text-ink-secondary leading-relaxed">
            {sentMessage} Recovery links expire in{" "}
            <span className="font-mono font-semibold text-ink-primary tabular-nums">15:00</span>.
          </p>
          <Button variant="outline" className="w-full" onClick={handleStartOver}>
            Use a different email
          </Button>
        </div>
      )}

      {step === "reset" && (
        <form onSubmit={handleReset} className="space-y-4">
          <div>
            <h1 className="font-display text-[22px] font-semibold text-ink-primary">
              Set a new password
            </h1>
            <p className="text-[13.5px] text-ink-secondary mt-1">
              All existing active sessions are revoked immediately upon completion.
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
          <div className="space-y-2">
            <Input
              id="recovery-new-password"
              name="new_password"
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <PasswordStrengthMeter password={newPassword} />
          </div>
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
          <Button type="submit" className="w-full h-10" loading={submitting}>
            Update password
          </Button>
        </form>
      )}

      {step === "completed" && (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-status-verified-fg">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>Password updated</span>
          </div>
          <h1 className="font-display text-[22px] font-semibold text-ink-primary">You can sign in now</h1>
          <p className="text-[13.5px] text-ink-secondary">
            Your password has been changed and all prior sessions were revoked for security.
          </p>
          <Link
            href="/login"
            className="w-full h-10 min-h-[44px] sm:min-h-[38px] rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold flex items-center justify-center hover:bg-action-hover transition-colors duration-quick"
          >
            Sign in with new password
          </Link>
        </div>
      )}

      {step === "expired" && (
        <div className="space-y-4">
          <div className="section-label text-status-critical-fg">Token expired or invalid</div>
          <h1 className="font-display text-[22px] font-semibold text-ink-primary">
            Recovery link is no longer valid
          </h1>
          <p className="text-[13.5px] text-ink-secondary">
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
        <AuthSplitShell>
          <AuthCardSkeleton embedded />
        </AuthSplitShell>
      }
    >
      <ForgotPasswordContent />
    </Suspense>
  );
}
