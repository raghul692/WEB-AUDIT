"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { purgeLegacyStoredToken, setStoredWorkspaceId } from "@/lib/auth";
import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import { Button } from "@/components/ui/button";
import { AuthCardSkeleton } from "@/components/ui/skeleton";

function GoogleCallbackContent() {
  const searchParams = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const oauthErr = searchParams.get("error");

    if (oauthErr) {
      setError(`Google OAuth cancelled or failed (${oauthErr}).`);
      return;
    }
    if (!code) {
      setError("Authorization code missing from Google callback.");
      return;
    }

    purgeLegacyStoredToken();
    apiJson<{
      workspace?: { id: string };
    }>("/api/v1/auth/google/callback", {
      method: "POST",
      skipAuthRedirect: true,
      body: JSON.stringify({ code, state }),
    })
      .then((res) => {
        if (res.workspace?.id) setStoredWorkspaceId(res.workspace.id);
        const pending = window.sessionStorage.getItem("wa_pending_quick_url") || "";
        window.location.href = pending
          ? `/dashboard?quick_url=${encodeURIComponent(pending)}`
          : "/dashboard";
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to complete Google sign-in.");
      });
  }, [searchParams]);

  return (
    <AuthSplitShell statusBadge="Google OAuth · BFF Exchange">
      {error ? (
        <div className="space-y-4 text-center py-2">
          <div className="w-11 h-11 rounded-[8px] bg-status-critical-bg border border-status-critical-border text-status-critical-fg flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-[20px] font-semibold text-ink-primary">
              Google Sign-In Failed
            </h1>
            <p className="text-[13.5px] text-ink-secondary">{error}</p>
          </div>
          <Link href="/login" className="block">
            <Button variant="outline" className="w-full">
              Return to Sign In
            </Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4 text-center py-4" role="status" aria-live="polite">
          <div className="w-11 h-11 rounded-[8px] bg-status-verified-bg border border-status-verified-border text-status-verified-fg flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="w-40 h-1.5 rounded-full skeleton-bar mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h1 className="font-display text-[20px] font-semibold text-ink-primary">
              Completing Google Sign-In
            </h1>
            <p className="text-[13.5px] text-ink-secondary">
              Exchanging OAuth authorization code for an HttpOnly workspace session…
            </p>
          </div>
        </div>
      )}
    </AuthSplitShell>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<AuthCardSkeleton />}>
      <GoogleCallbackContent />
    </Suspense>
  );
}
