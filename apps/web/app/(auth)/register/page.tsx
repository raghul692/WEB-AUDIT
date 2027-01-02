"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Globe, ShieldPlus } from "lucide-react";
import { apiRequest, parseErrorResponse } from "@/lib/api-client";
import { purgeLegacyStoredToken } from "@/lib/auth";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft-storage";
import { sanitizeReturnTo } from "@/lib/safe-redirect";
import { registerSchema } from "@/lib/validators";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { AuthModeSwitcher } from "@/components/shells/auth-mode-switcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordStrengthMeter } from "@/components/ui/password-strength";
import { AuthCardSkeleton } from "@/components/ui/skeleton";
import { GoogleSignInButton } from "@/components/google-signin-button";

function RegisterFormContent() {
  const searchParams = useSearchParams();
  const quickUrl = searchParams.get("quick_url") || "";
  const returnTo = sanitizeReturnTo(searchParams.get("returnTo"), "/dashboard");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceSlug, setWorkspaceSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    purgeLegacyStoredToken();
    const draft = loadDraft<{ email?: string; workspaceName?: string; workspaceSlug?: string }>("register");
    if (!draft) return;
    if (draft.email) setEmail(draft.email);
    if (draft.workspaceName) setWorkspaceName(draft.workspaceName);
    if (draft.workspaceSlug) {
      setWorkspaceSlug(draft.workspaceSlug);
      setSlugEdited(true);
    }
  }, []);

  useEffect(() => {
    if (!email && !workspaceName && !workspaceSlug) return;
    saveDraft("register", { email, workspaceName, workspaceSlug });
  }, [email, workspaceName, workspaceSlug]);

  function autoSlug(name: string) {
    setWorkspaceName(name);
    if (!slugEdited) {
      setWorkspaceSlug(
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 48)
      );
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    const parsed = registerSchema.safeParse({
      email,
      password,
      workspace_name: workspaceName,
      workspace_slug: workspaceSlug,
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "");
        if (key) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setLoading(true);
    try {
      const response = await apiRequest("/api/v1/auth/register", {
        method: "POST",
        skipAuthRedirect: true,
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        const apiErr = await parseErrorResponse(response);
        if (apiErr.fieldErrors.length > 0) {
          const nextFieldErrs: Record<string, string> = {};
          for (const fe of apiErr.fieldErrors) {
            const cleanMsg = fe.message.replace(/^Value error,\s*/i, "").trim();
            if (fe.field && fe.field !== "request") {
              nextFieldErrs[fe.field] = cleanMsg;
            }
          }
          setFieldErrors(nextFieldErrs);
        }
        throw apiErr;
      }
      await response.json().catch(() => null);
      clearDraft("register");
      const pending =
        quickUrl ||
        (typeof window !== "undefined" ? window.sessionStorage.getItem("wa_pending_quick_url") || "" : "");
      window.location.href = pending
        ? `/dashboard?quick_url=${encodeURIComponent(pending)}`
        : returnTo;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitShell>
      <AuthModeSwitcher active="register" quickUrl={quickUrl} returnTo={returnTo} />

      <div>
        <h1 className="font-display text-[24px] font-semibold text-ink-primary tracking-[-0.025em]">
          Create workspace
        </h1>
        <p className="mt-1 text-[13.5px] text-ink-secondary">
          Provision an isolated tenant for bounded web security and quality audits.
        </p>
      </div>

      {quickUrl && (
        <div className="rounded-[6px] bg-accent-soft border border-accent-border px-3 py-2 text-[12.5px] text-accent flex items-center gap-2">
          <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            <span>Queued URL: </span>
            <span className="font-mono">{quickUrl}</span>
          </span>
        </div>
      )}

      <GoogleSignInButton quickUrl={quickUrl} label="Sign up with Google" />

      <div className="flex items-center gap-3 text-[12px] text-ink-muted">
        <span className="flex-1 h-px bg-subtle" />
        <span>or provision with email</span>
        <span className="flex-1 h-px bg-subtle" />
      </div>

      {error && (
        <div
          className="rounded-[6px] bg-status-critical-bg border border-status-critical-border px-3 py-2 text-[13px] text-status-critical-fg"
          role="alert"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleRegister} className="space-y-3.5" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="reg-ws-name"
            name="workspace_name"
            label="Workspace name"
            type="text"
            autoComplete="organization"
            value={workspaceName}
            error={fieldErrors.workspace_name}
            onChange={(e) => autoSlug(e.target.value)}
            placeholder="Core WebOps"
          />
          <Input
            id="reg-ws-slug"
            name="workspace_slug"
            label="Workspace slug"
            type="text"
            autoComplete="off"
            value={workspaceSlug}
            error={fieldErrors.workspace_slug}
            onChange={(e) => {
              const val = e.target.value.toLowerCase();
              setWorkspaceSlug(val);
              setSlugEdited(val.length > 0);
            }}
            placeholder="core-webops"
            className="font-mono"
          />
        </div>

        <Input
          id="reg-email"
          name="email"
          label="Work email"
          type="email"
          autoComplete="email"
          value={email}
          error={fieldErrors.email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@yourcompany.com"
        />

        <div className="space-y-2">
          <Input
            id="reg-password"
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            value={password}
            error={fieldErrors.password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
          />
          <PasswordStrengthMeter password={password} />
        </div>

        <Button type="submit" loading={loading} className="w-full h-10">
          <ShieldPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Create workspace</span>
        </Button>

        <p className="text-[11.5px] text-ink-muted leading-relaxed text-center pt-0.5">
          By creating a workspace you agree to the{" "}
          <Link href="/terms" className="text-ink-secondary hover:text-accent underline underline-offset-2">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-ink-secondary hover:text-accent underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </AuthSplitShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <AuthSplitShell>
          <AuthCardSkeleton embedded />
        </AuthSplitShell>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
