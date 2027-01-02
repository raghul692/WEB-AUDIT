"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser, type AuthUser } from "@/components/auth-user-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface MeData {
  id: string;
  email: string;
  display_name?: string | null;
  role: string;
  workspace_name: string;
  mfa_enabled?: boolean;
  preferences?: {
    timezone?: string;
    landing_route?: string;
    critical_alerts?: boolean;
    scan_digest?: boolean;
  };
}

export default function PersonalAccountPage() {
  const { user: authUser, isProvided, refreshUser, setUserData } = useAuthUser();
  const [me, setMe] = useState<MeData | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [landingRoute, setLandingRoute] = useState("/dashboard");
  const [critAlerts, setCritAlerts] = useState(true);
  const [scanDigest, setScanDigest] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [err, setErr] = useState("");

  const applyMe = useCallback((data: MeData) => {
    setMe(data);
    setDisplayName(data.display_name || "");
    const prefs = data.preferences || {};
    if (typeof prefs.timezone === "string" && prefs.timezone) setTimezone(prefs.timezone);
    if (typeof prefs.landing_route === "string" && prefs.landing_route) setLandingRoute(prefs.landing_route);
    if (typeof prefs.critical_alerts === "boolean") setCritAlerts(prefs.critical_alerts);
    if (typeof prefs.scan_digest === "boolean") setScanDigest(prefs.scan_digest);
  }, []);

  const loadAccount = useCallback(async () => {
    setErr("");
    try {
      const data = isProvided ? await refreshUser() : await apiJson<MeData>("/api/v1/auth/me");
      if (data) applyMe(data as MeData);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load account profile.");
    }
  }, [applyMe, isProvided, refreshUser]);

  useEffect(() => {
    if (isProvided && authUser) {
      applyMe(authUser as MeData);
      return;
    }
    if (!isProvided) {
      void loadAccount();
    }
  }, [applyMe, authUser, isProvided, loadAccount]);

  async function savePreferences(overrides?: { critical_alerts?: boolean; scan_digest?: boolean }) {
    setSaving(true);
    setErr("");
    setSaved("");
    try {
      const updated = await apiJson<MeData>("/api/v1/auth/me/preferences", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: displayName.trim() || null,
          timezone,
          landing_route: landingRoute,
          critical_alerts: overrides?.critical_alerts ?? critAlerts,
          scan_digest: overrides?.scan_digest ?? scanDigest,
        }),
      });
      applyMe(updated);
      if (isProvided) {
        setUserData(updated as unknown as AuthUser);
      }
      setSaved("Account preferences saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save account preferences.");
    } finally {
      setSaving(false);
    }
  }

  function handleSavePrefs(e: React.FormEvent) {
    e.preventDefault();
    void savePreferences();
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Account, MFA &amp; Notifications
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Manage personal credentials, two-factor enrollment, display timezone, and alert routing.
          </p>
        </div>
        <Link
          href="/mfa"
          className="min-h-11 sm:min-h-9 px-3.5 rounded-md bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center transition-colors duration-quick"
        >
          {me?.mfa_enabled ? "Manage MFA →" : "Configure TOTP MFA →"}
        </Link>
      </section>

      {err && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{err}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadAccount()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {saved && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {saved}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form onSubmit={handleSavePrefs} className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-medium text-ink-primary">Personal Identity &amp; Preferences</h2>
            <span className="font-mono text-xs text-ink-muted">{me?.id.slice(0, 10) || "N/A"}</span>
          </div>

          <Input
            label="Primary work email"
            value={me?.email || ""}
            readOnly
            placeholder="Loaded from active session"
          />
          <Input
            label="Display name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Optional operator display name"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="account-timezone" className="block text-sm font-medium text-ink-secondary">
                Display timezone
              </label>
              <select
                id="account-timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong text-sm text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST · UTC+05:30)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="account-landing" className="block text-sm font-medium text-ink-secondary">
                Default landing route
              </label>
              <select
                id="account-landing"
                value={landingRoute}
                onChange={(e) => setLandingRoute(e.target.value)}
                className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong text-sm text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
              >
                <option value="/dashboard">Workspace Overview</option>
                <option value="/dashboard/findings">Findings Explorer</option>
                <option value="/dashboard/scans">Scans Queue</option>
                <option value="/dashboard/projects">Projects</option>
                <option value="/dashboard/reports">Reports</option>
              </select>
            </div>
          </div>

          <Button type="submit" loading={saving} disabled={!me}>
            Save Preferences
          </Button>
        </form>

        <div className="space-y-5">
          <section className="rounded-lg bg-sheet border border-subtle p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-medium text-ink-primary">Two-Factor Factors &amp; Recovery</h2>
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${me?.mfa_enabled ? "text-status-verified-fg" : "text-ink-muted"}`}
                aria-hidden="true"
              />
            </div>
            <div className="divide-y divide-subtle text-sm">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-ink-primary font-medium">Authenticator App (TOTP)</div>
                  <div className="text-xs text-ink-muted tabular-nums">
                    RFC 6238 · {me?.mfa_enabled ? "Active" : "Not enrolled"}
                  </div>
                </div>
                <Link
                  href="/mfa"
                  className="min-h-11 sm:min-h-8 inline-flex items-center text-sm font-medium text-accent hover:underline"
                >
                  {me?.mfa_enabled ? "Manage" : "Enable"}
                </Link>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-ink-primary font-medium">Workspace Role</div>
                  <div className="text-xs text-ink-muted">{me?.workspace_name || "Active workspace"}</div>
                </div>
                <span className="text-xs font-semibold text-status-verified-fg uppercase">
                  {me?.role || "member"}
                </span>
              </div>
            </div>
          </section>

          <section className="rounded-lg bg-sheet border border-subtle p-5 space-y-3">
            <h2 className="text-base font-medium text-ink-primary">Alert Routing</h2>
            <label className="flex items-center justify-between gap-3 py-1.5 min-h-11 sm:min-h-9 cursor-pointer text-sm">
              <span className="text-ink-secondary">Immediate email on Critical confirmed finding</span>
              <input
                type="checkbox"
                checked={critAlerts}
                onChange={(e) => {
                  const next = e.target.checked;
                  setCritAlerts(next);
                  void savePreferences({ critical_alerts: next });
                }}
                className="w-4 h-4 rounded border-strong bg-code accent-action shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-3 py-1.5 min-h-11 sm:min-h-9 cursor-pointer text-sm">
              <span className="text-ink-secondary">Daily completed scan summary digest</span>
              <input
                type="checkbox"
                checked={scanDigest}
                onChange={(e) => {
                  const next = e.target.checked;
                  setScanDigest(next);
                  void savePreferences({ scan_digest: next });
                }}
                className="w-4 h-4 rounded border-strong bg-code accent-action shrink-0"
              />
            </label>
          </section>
        </div>
      </div>
    </div>
  );
}
