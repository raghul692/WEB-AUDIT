"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Palette, RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface MeWorkspaceSettings {
  workspace_id: string;
  workspace_name: string;
  workspace_data_region?: string;
  workspace_require_mfa?: boolean;
  workspace_enforce_sso?: boolean;
}

interface BrandProfilePayload {
  id?: string;
  agency_name: string;
  accent_hex: string;
  footer_disclaimer?: string | null;
}

export default function DashboardSettingsPage() {
  const [workspaceId, setWorkspaceId] = useState("");
  const [wsName, setWsName] = useState("");
  const [region, setRegion] = useState("ap-south-1");
  const [requireMfa, setRequireMfa] = useState(false);
  const [enforceSso, setEnforceSso] = useState(false);

  const [agencyName, setAgencyName] = useState("");
  const [accentHex, setAccentHex] = useState("#E2944B");
  const [footerDisclaimer, setFooterDisclaimer] = useState("");

  const [savingWs, setSavingWs] = useState(false);
  const [savingBrand, setSavingBrand] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadSettings = useCallback(async () => {
    setErr("");
    try {
      const [me, brand] = await Promise.all([
        apiJson<MeWorkspaceSettings>("/api/v1/auth/me"),
        apiJson<BrandProfilePayload | null>("/api/v1/brand-profiles").catch(() => null),
      ]);
      setWorkspaceId(me.workspace_id);
      setWsName(me.workspace_name);
      if (me.workspace_data_region) setRegion(me.workspace_data_region);
      setRequireMfa(Boolean(me.workspace_require_mfa));
      setEnforceSso(Boolean(me.workspace_enforce_sso));
      if (brand) {
        setAgencyName(brand.agency_name || "");
        setAccentHex(brand.accent_hex || "#E2944B");
        setFooterDisclaimer(brand.footer_disclaimer || "");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load workspace settings.");
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSaveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setSavingWs(true);
    setMsg("");
    setErr("");
    try {
      const updated = await apiJson<{
        name: string;
        data_region: string;
        require_mfa: boolean;
        enforce_sso: boolean;
      }>(`/api/v1/workspaces/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: wsName.trim(),
          data_region: region,
          require_mfa: requireMfa,
          enforce_sso: enforceSso,
        }),
      });
      setWsName(updated.name);
      setRegion(updated.data_region);
      setRequireMfa(Boolean(updated.require_mfa));
      setEnforceSso(Boolean(updated.enforce_sso));
      setMsg("Workspace settings & access policies saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save workspace settings.");
    } finally {
      setSavingWs(false);
    }
  }

  async function handleSaveBrand(e: React.FormEvent) {
    e.preventDefault();
    if (!agencyName.trim()) {
      setErr("Agency or organization name is required for report branding.");
      return;
    }
    setSavingBrand(true);
    setMsg("");
    setErr("");
    try {
      const saved = await apiJson<BrandProfilePayload>("/api/v1/brand-profiles", {
        method: "PUT",
        body: JSON.stringify({
          agency_name: agencyName.trim(),
          accent_hex: accentHex.trim() || "#E2944B",
          footer_disclaimer: footerDisclaimer.trim() || null,
        }),
      });
      setAgencyName(saved.agency_name);
      setAccentHex(saved.accent_hex);
      setFooterDisclaimer(saved.footer_disclaimer || "");
      setMsg("Report branding profile saved.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save brand profile.");
    } finally {
      setSavingBrand(false);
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
            Manage workspace identity, region, access policies, and PDF report branding.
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
          <Button variant="outline" size="sm" onClick={() => void loadSettings()}>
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
        <form onSubmit={handleSaveWorkspace} className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <h2 className="text-base font-medium text-ink-primary">Workspace &amp; Security Policy</h2>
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

          <label className="flex items-start justify-between gap-4 py-2.5 border-t border-subtle cursor-pointer min-h-11">
            <div>
              <div className="text-sm font-medium text-ink-primary">Require two-factor authentication</div>
              <div className="text-xs text-ink-muted mt-0.5">
                Require workspace members to enroll a TOTP authenticator app.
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
              <div className="text-sm font-medium text-ink-primary">Enforce SSO for members</div>
              <div className="text-xs text-ink-muted mt-0.5">
                Prefer workspace OAuth/SSO sign-in for non-owner accounts.
              </div>
            </div>
            <input
              type="checkbox"
              checked={enforceSso}
              onChange={(e) => setEnforceSso(e.target.checked)}
              className="mt-1 w-4 h-4 rounded border-strong bg-code accent-action shrink-0"
            />
          </label>

          <div className="flex justify-end pt-1">
            <Button type="submit" loading={savingWs} disabled={!workspaceId}>
              Save workspace settings
            </Button>
          </div>
        </form>

        <form onSubmit={handleSaveBrand} className="rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-accent" aria-hidden="true" />
            <h2 className="text-base font-medium text-ink-primary">PDF Report Branding</h2>
          </div>
          <p className="text-xs text-ink-secondary">
            Customize the organization header, accent hex, and footer disclaimer embedded in generated frozen PDF dossiers.
          </p>
          <Input
            label="Agency / organization label"
            placeholder="Acme Security Engineering"
            value={agencyName}
            onChange={(e) => setAgencyName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Accent hex color"
              placeholder="#E2944B"
              value={accentHex}
              onChange={(e) => setAccentHex(e.target.value)}
              pattern="^#[0-9A-Fa-f]{6}$"
              className="font-mono"
            />
            <Input
              label="Footer disclaimer (optional)"
              placeholder="Confidential — Client Audit Dossier"
              value={footerDisclaimer}
              onChange={(e) => setFooterDisclaimer(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="outline" loading={savingBrand} disabled={!workspaceId}>
              Save brand profile
            </Button>
          </div>
        </form>

        <section className="rounded-lg bg-sheet border border-subtle p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-ink-primary">Workspace Deletion &amp; Legal Holds</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Inspect legal holds, trigger workspace purge, or review cryptographic tombstone receipts.
            </p>
          </div>
          <Link
            href="/dashboard/settings/deletion"
            className="min-h-11 sm:min-h-9 px-3.5 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center"
          >
            Manage deletion →
          </Link>
        </section>
      </div>
    </div>
  );
}
