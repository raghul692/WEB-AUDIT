"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiJson } from "@/lib/api-client";
import { clearStoredAuth, setStoredWorkspaceId } from "@/lib/auth";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";

type InviteState = "accept" | "mismatch" | "expired";
const INVITE_TABS = [
  { value: "accept" as const, label: "Accept" },
  { value: "mismatch" as const, label: "Mismatch" },
  { value: "expired" as const, label: "Expired" },
];

function AcceptInvitationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";
  const [token, setToken] = useState(tokenParam);
  const [view, setView] = useState<InviteState>("accept");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!token.trim()) {
      setError("Paste your invitation token from the workspace invite email.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      // DEF-S2-05 resolved: invitation token transmitted in POST JSON body, never URL query string.
      const res = await apiJson<{ workspace_id?: string }>(
        "/api/v1/workspaces/invitations/accept",
        {
          method: "POST",
          body: JSON.stringify({ token: token.trim() }),
        }
      );
      if (res?.workspace_id) {
        setStoredWorkspaceId(res.workspace_id);
      }
      router.push("/dashboard");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not accept invitation";
      const lower = msg.toLowerCase();
      if (lower.includes("expired") || lower.includes("invalid")) {
        setView("expired");
      } else if (lower.includes("email") || lower.includes("mismatch")) {
        setView("mismatch");
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSignOutAndSwitch() {
    clearStoredAuth();
    router.push("/login");
  }

  return (
    <AuthSplitShell
      previewTitle="Scoped RBAC Permissions"
      previewBadge="Email-Bound Token"
      previewContent={
        <div className="rounded-control bg-code border border-subtle p-3.5 text-xs text-ink-secondary space-y-2">
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Scans</span>
            <span className="text-ink-primary">Launch &amp; compare runs</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Findings</span>
            <span className="text-ink-primary">Triage, verify &amp; retest</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Reports</span>
            <span className="text-ink-primary">Export &amp; share snapshots</span>
          </div>
        </div>
      }
    >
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
            ariaLabel="UI Preview State for invitation"
            idPrefix="invite-preview"
            options={INVITE_TABS}
            value={view}
            onChange={setView}
          />
        </div>
      </div>

      {view === "accept" && (
        <form onSubmit={handleAccept} className="space-y-4">
          <div>
            <h1 className="text-xl font-semibold text-ink-primary tracking-tight">
              Accept Workspace Invitation
            </h1>
            <p className="text-sm text-ink-secondary mt-1">
              Confirm your invitation token while signed in with the invited work email.
            </p>
          </div>
          {error && (
            <div
              role="alert"
              className="rounded-control bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg"
            >
              {error}
            </div>
          )}
          <Input
            label="Invitation token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="inv_live_..."
            className="font-mono"
          />
          <Button type="submit" loading={busy} className="w-full">
            Accept invitation &amp; join
          </Button>
        </form>
      )}

      {view === "mismatch" && (
        <div className="space-y-4">
          <div className="section-label text-status-medium-fg">Session mismatch</div>
          <h1 className="text-xl font-semibold text-ink-primary">Signed in with a different email</h1>
          <p className="text-sm text-ink-secondary">
            This invitation is bound to a specific work email address. Sign out to clear your active session and authenticate with the invited account.
          </p>
          <Button type="button" onClick={handleSignOutAndSwitch} className="w-full">
            Sign out &amp; switch account
          </Button>
        </div>
      )}

      {view === "expired" && (
        <div className="space-y-4">
          <div className="section-label text-status-critical-fg">Invitation expired</div>
          <h1 className="text-xl font-semibold text-ink-primary">
            This invitation has expired or been revoked
          </h1>
          <p className="text-sm text-ink-secondary">
            Contact your workspace Owner or Admin to generate a fresh team invitation.
          </p>
          <Link
            href="/login"
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] rounded-control border border-strong text-sm font-medium text-ink-primary flex items-center justify-center hover:bg-interactive transition-colors duration-quick"
          >
            Return to sign in
          </Link>
        </div>
      )}
    </AuthSplitShell>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <AcceptInvitationContent />
    </Suspense>
  );
}
