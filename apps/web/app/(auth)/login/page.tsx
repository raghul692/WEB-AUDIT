"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Globe } from "lucide-react";
import { apiRequest, ApiError } from "@/lib/api-client";
import { setStoredToken } from "@/lib/auth";
import { sanitizeReturnTo } from "@/lib/safe-redirect";
import { loginSchema } from "@/lib/validators";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleSignInButton } from "@/components/google-signin-button";

function LoginFormContent() {
  const searchParams = useSearchParams();
  const quickUrl = searchParams.get("quick_url") || "";
  const returnTo = sanitizeReturnTo(searchParams.get("returnTo"), "/dashboard");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errs: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "email") errs.email = issue.message;
        if (issue.path[0] === "password") errs.password = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setLoading(true);
    try {
      const response = await apiRequest("/api/v1/auth/login", {
        method: "POST",
        skipAuthRedirect: true,
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        const errData = (await response.json().catch(() => null)) as { detail?: string } | null;
        throw new ApiError(
          response.status,
          "LOGIN_FAILED",
          errData?.detail || "Incorrect email or password"
        );
      }
      const data = (await response.json()) as { access_token?: string };
      if (data.access_token) {
        setStoredToken(data.access_token);
      }
      const pending =
        quickUrl ||
        (typeof window !== "undefined" ? window.sessionStorage.getItem("wa_pending_quick_url") || "" : "");
      window.location.href = pending
        ? `/dashboard?quick_url=${encodeURIComponent(pending)}`
        : returnTo;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitShell>
      <div>
        <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em]">Sign in</h1>
        <p className="mt-1.5 text-[14px] text-ink-secondary">
          Access your verified domains, active scans, and audit reports.
        </p>
      </div>

      {quickUrl && (
        <div className="rounded-[6px] bg-accent-soft border border-accent-border px-3 py-2 text-[12.5px] text-accent flex items-center gap-2">
          <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Queued URL: <span className="font-mono">{quickUrl}</span>
          </span>
        </div>
      )}

      {error && (
        <div
          className="rounded-[6px] bg-status-critical-bg border border-status-critical-border px-3 py-2 text-[13px] text-status-critical-fg"
          role="alert"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-3.5" noValidate>
        <Input
          id="login-email"
          label="Work email"
          type="email"
          autoComplete="email"
          value={email}
          error={fieldErrors.email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourcompany.com"
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-ink-secondary">
            <label htmlFor="login-password" className="font-medium">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-[12.5px] text-accent font-medium hover:underline underline-offset-4 min-h-[28px] inline-flex items-center"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            error={fieldErrors.password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
          />
        </div>

        <Button type="submit" loading={loading} className="w-full">
          Sign in
        </Button>
      </form>

      <div className="flex items-center gap-3 text-[12.5px] text-ink-muted">
        <span className="flex-1 h-px bg-subtle" />
        <span>or</span>
        <span className="flex-1 h-px bg-subtle" />
      </div>

      <GoogleSignInButton quickUrl={quickUrl} label="Continue with Google" />

      <p className="text-[13px] text-ink-secondary text-center">
        New to Website Audit?{" "}
        <Link
          href={quickUrl ? `/register?quick_url=${encodeURIComponent(quickUrl)}` : "/register"}
          className="text-accent font-medium hover:underline underline-offset-4"
        >
          Create workspace
        </Link>
      </p>
    </AuthSplitShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <LoginFormContent />
    </Suspense>
  );
}
