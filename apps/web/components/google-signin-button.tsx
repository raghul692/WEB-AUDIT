"use client";

import React, { useState } from "react";
import { Info } from "lucide-react";
import { ApiError, apiJson } from "@/lib/api-client";
import { validateOAuthUrl } from "@/lib/safe-redirect";

export interface GoogleSignInButtonProps {
  readonly quickUrl?: string;
  readonly label?: string;
}

export function GoogleSignInButton({
  quickUrl,
  label = "Continue with Google",
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);
  const [setupNote, setSetupNote] = useState("");

  async function handleGoogleClick() {
    setSetupNote("");
    setLoading(true);
    try {
      if (quickUrl && typeof window !== "undefined") {
        window.sessionStorage.setItem("wa_pending_quick_url", quickUrl);
      }
      const data = await apiJson<{ url: string }>("/api/v1/auth/google/url", {
        skipAuthRedirect: true,
      });
      const validated = validateOAuthUrl(data.url);
      if (!validated.ok) {
        setSetupNote(validated.error);
        return;
      }
      window.location.href = validated.href;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 501 || err.code === "GOOGLE_OAUTH_NOT_CONFIGURED")) {
        setSetupNote(
          "Google sign-in is not configured in this environment. Use email and password below."
        );
      } else {
        setSetupNote(err instanceof Error ? err.message : "Google sign-in is unavailable right now.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2 w-full">
      <button
        type="button"
        disabled={loading}
        aria-busy={loading || undefined}
        onClick={handleGoogleClick}
        className="relative overflow-hidden w-full h-10 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-[6px] bg-elevated/80 border border-strong hover:bg-interactive text-[13.5px] font-medium text-ink-primary flex items-center justify-center gap-2.5 transition-colors duration-quick focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading && (
          <span
            aria-hidden="true"
            className="skeleton-bar absolute inset-x-0 bottom-0 h-[2px] bg-accent opacity-75"
          />
        )}
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{loading ? "Connecting to Google…" : label}</span>
      </button>

      {setupNote && (
        <div
          role="status"
          className="rounded-[6px] bg-status-medium-bg border border-status-medium-border px-3 py-2 text-[12.5px] text-status-medium-fg flex items-start gap-2"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{setupNote}</span>
        </div>
      )}
    </div>
  );
}
