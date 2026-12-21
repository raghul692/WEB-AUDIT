"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { setStoredToken, setStoredWorkspaceId } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/ui/brand-mark";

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

    apiJson<{
      access_token: string;
      workspace?: { id: string };
    }>("/api/v1/auth/google/callback", {
      method: "POST",
      skipAuthRedirect: true,
      body: JSON.stringify({ code, state }),
    })
      .then((res) => {
        if (res.access_token) setStoredToken(res.access_token);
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
    <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
      <div className="w-full max-w-[420px] rounded-[10px] bg-sheet border border-subtle shadow-grounded p-7 text-center space-y-4">
        <div className="flex justify-center">
          <BrandMark size={28} />
        </div>
        {error ? (
          <>
            <div className="w-10 h-10 rounded-[8px] bg-status-critical-bg border border-status-critical-border text-status-critical-fg flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-[18px] font-semibold text-ink-primary">Google Sign-In Failed</h1>
            <p className="text-[13.5px] text-ink-secondary">{error}</p>
            <Link href="/login" className="inline-block">
              <Button variant="outline">Return to Sign In</Button>
            </Link>
          </>
        ) : (
          <>
            <div className="w-40 h-1.5 rounded-full skeleton-bar mx-auto" aria-hidden="true" />
            <h1 className="text-[18px] font-semibold text-ink-primary">Completing Google Sign-In</h1>
            <p className="text-[13.5px] text-ink-secondary">
              Binding workspace session and verifying token…
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <GoogleCallbackContent />
    </Suspense>
  );
}
