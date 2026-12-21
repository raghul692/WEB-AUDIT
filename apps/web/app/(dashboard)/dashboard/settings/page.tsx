"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function DashboardSettingsPage() {
  const [workspaceId, setWorkspaceId] = useState("");
  const [wsName, setWsName] = useState("");
  const [region, setRegion] = useState("ap-south-1");
  const [requireMfa, setRequireMfa] = useState(false);
  const [enforceSso, setEnforceSso] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadWorkspace = useCallback(async () => {
    setErr("");
    try {
      const me = await apiJson<{ workspace_id: string; workspace_name: string }>("/api/v1/auth/me");
      setWorkspaceId(me.workspace_id);
      setWsName(me.workspace_name);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load workspace details.");
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      await apiJson(`/api/v1/workspaces/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: wsName.trim() }),
      });
      setMsg("Workspace settings saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save workspace settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Manage workspace identity, team governance, security policies, and audit ledger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/team"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Team &amp; RBAC
          </Link>
          <Link
            href="/dashboard/audit-logs"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Audit Logs →
          </Link>
        </div>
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
          <Button variant="outline" size="sm" onClick={loadWorkspace}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {msg && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {msg}
        </div>
      )}

      <div className="max-w-2xl space-y-6">
        <form onSubmit={handleSave} className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <h2 className="text-base font-medium text-ink-primary">Workspace</h2>
          <Input
            label="Workspace name"
            placeholder="Your organization workspace"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label htmlFor="ws-region-set" className="block text-sm font-medium text-ink-secondary">
              Scan execution region
            </label>
            <select
              id="ws-region-set"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong text-sm text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            >
              <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              <option value="us-east-1">us-east-1 (Virginia)</option>
              <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
            </select>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={saving} disabled={!workspaceId}>
              Save workspace
            </Button>
          </div>
        </form>

        <section className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <div>
            <h2 className="text-base font-medium text-ink-primary">Security &amp; access</h2>
            <p className="text-xs text-ink-secondary mt-1">
              Workspace authentication policy controls (UI policy flags; SAML/MFA backend enforcement pending).
            </p>
          </div>
          <label className="flex items-start justify-between gap-4 py-2.5 border-t border-subtle cursor-pointer min-h-11">
            <div>
              <div className="text-sm font-medium text-ink-primary">Require two-factor authentication</div>
              <div className="text-xs text-ink-muted mt-0.5">
                Members must enroll an authenticator app or passkey.
              </div>
            </div>
            <input
              type="checkbox"
              checked={requireMfa}
              onChange={(e) => setRequireMfa(e.target.checked)}
              className="mt-1 w-4 h-4 rounded border-strong bg-code accent-action shrink-0"
            />
          </label>
          <label className="flex items-start justify-between gap-4 py-2.5 border-t border-subtle cursor-pointer min-h-11">
            <div>
              <div className="text-sm font-medium text-ink-primary">Enforce SAML SSO</div>
              <div className="text-xs text-ink-muted mt-0.5">
                Disable password sign-in for non-owner accounts.
              </div>
            </div>
            <input
              type="checkbox"
              checked={enforceSso}
              onChange={(e) => setEnforceSso(e.target.checked)}
              className="mt-1 w-4 h-4 rounded border-strong bg-code accent-action shrink-0"
            />
          </label>
        </section>
      </div>
    </div>
  );
}
