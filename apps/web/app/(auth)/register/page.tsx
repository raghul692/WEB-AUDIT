"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Globe } from "lucide-react";
import { apiRequest, parseErrorResponse } from "@/lib/api-client";
import { purgeLegacyStoredToken } from "@/lib/auth";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft-storage";
import { sanitizeReturnTo } from "@/lib/safe-redirect";
import { registerSchema } from "@/lib/validators";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleSignInButton } from "@/components/google-signin-button";

const ONBOARDING_STEPS = [
  {
    num: "01",
    title: "Verify domain ownership",
    desc: "Confirm control via DNS TXT record before any deep active scan runs.",
  },
  {
    num: "02",
    title: "Run non-destructive checks",
    desc: "Inspect TLS, headers, cookies, and public routes with bounded rate limits.",
  },
  {
    num: "03",
    title: "Share redacted proof",
    desc: "Export frozen PDF snapshots or share read-only links with your team.",
  },
] as const;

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
    // Password is intentionally excluded (and stripped by saveDraft).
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
    <AuthSplitShell
      previewTitle="Workspace Setup"
      previewBadge="Tenant RLS Isolated"
      previewContent={
        <div className="divide-y divide-subtle">
          {ONBOARDING_STEPS.map((step) => (
            <div key={step.num} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
              <span className="text-[12px] font-semibold text-accent pt-0.5 tabular-nums">
                {step.num}
              </span>
              <div>
                <div className="text-[13.5px] font-semibold text-ink-primary">{step.title}</div>
                <p className="text-[12.5px] text-ink-secondary mt-0.5 leading-relaxed">{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      }
    >
      <div>
        <h1 className="text-[22px] font-semibold text-ink-primary tracking-[-0.025em]">
          Create workspace
        </h1>
        <p className="mt-1.5 text-[14px] text-ink-secondary">
          Start auditing your verified domains with reproducible evidence.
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

      {error && (
        <div
          className="rounded-[6px] bg-status-critical-bg border border-status-critical-border px-3 py-2 text-[13px] text-status-critical-fg"
          role="alert"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleRegister} className="space-y-3" noValidate>
        <Input
          id="reg-ws-name"
          name="workspace_name"
          label="Workspace name"
          type="text"
          autoComplete="organization"
          value={workspaceName}
          error={fieldErrors.workspace_name}
          onChange={(e) => autoSlug(e.target.value)}
          placeholder="Your workspace name"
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
          placeholder="your-workspace-slug"
          className="font-mono"
        />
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
        <Input
          id="reg-password"
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          value={password}
          error={fieldErrors.password}
          hint="Minimum 8 characters"
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" loading={loading} className="w-full">
          Create workspace
        </Button>
      </form>

      <div className="flex items-center gap-3 text-[12.5px] text-ink-muted">
        <span className="flex-1 h-px bg-subtle" />
        <span>or</span>
        <span className="flex-1 h-px bg-subtle" />
      </div>

      <GoogleSignInButton quickUrl={quickUrl} label="Sign up with Google" />

      <p className="text-[13px] text-ink-secondary text-center">
        Already have a workspace?{" "}
        <Link
          href={quickUrl ? `/login?quick_url=${encodeURIComponent(quickUrl)}` : "/login"}
          className="text-accent font-medium hover:underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </AuthSplitShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <RegisterFormContent />
    </Suspense>
  );
}
