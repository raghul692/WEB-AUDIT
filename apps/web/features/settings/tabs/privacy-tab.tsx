"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Download, Eraser, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateUtc } from "@/lib/api-utils";
import { SettingCard } from "../components/setting-card";
import { ToggleRow } from "../components/toggle-row";
import type { PrivacyAuditConfig, UserSettings } from "../types";

export interface PrivacyTabProps {
  readonly settings: UserSettings;
  readonly highlightedAnchorId?: string | null;
  readonly onUpdatePrivacy: (next: PrivacyAuditConfig) => Promise<void>;
  readonly onRefreshAuditLog: () => Promise<void>;
  readonly onNotify: (tone: "success" | "error" | "info", message: string) => void;
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildPersonalExportCsv(settings: UserSettings): string {
  const header = ["Section", "Key", "Value"].map(escapeCsvCell).join(",");
  const rows: [string, string, string][] = [
    ["Account", "User ID", settings.userId],
    ["Account", "Display Name", settings.account.displayName],
    ["Account", "Email", settings.account.email],
    ["Account", "MFA Enabled", String(settings.account.mfaEnabled)],
    ["Account", "Timezone", settings.account.timezone],
    ["Appearance", "Theme", settings.appearance.theme],
    ["Appearance", "High Contrast", String(settings.appearance.highContrast)],
    ["Appearance", "Reduced Motion", String(settings.appearance.reducedMotion)],
    ["Privacy", "Telemetry Opt-In", String(settings.privacy.telemetryOptIn)],
    ["Privacy", "Retention Days", String(settings.privacy.retentionDays)],
  ];
  const lines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [header, ...lines].join("\n");
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function PrivacyTab({
  settings,
  highlightedAnchorId,
  onUpdatePrivacy,
  onRefreshAuditLog,
  onNotify,
}: PrivacyTabProps) {
  const [refreshingLogs, setRefreshingLogs] = useState(false);
  const [logFilter, setLogFilter] = useState("");
  const { privacy } = settings;

  function handleExport(format: "json" | "csv") {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "json") {
      const sanitizedPayload = {
        exportedAt: new Date().toISOString(),
        userId: settings.userId,
        account: {
          displayName: settings.account.displayName,
          email: settings.account.email,
          timezone: settings.account.timezone,
          mfaEnabled: settings.account.mfaEnabled,
        },
        appearance: settings.appearance,
        notifications: settings.notifications,
        privacy: {
          telemetryOptIn: privacy.telemetryOptIn,
          crashReportsOptIn: privacy.crashReportsOptIn,
          retentionDays: privacy.retentionDays,
        },
        recentActivity: privacy.recentActivity,
      };
      triggerFileDownload(
        `website-audit-personal-data-${stamp}.json`,
        JSON.stringify(sanitizedPayload, null, 2),
        "application/json"
      );
      onNotify("success", "Personal settings archive exported (JSON).");
      return;
    }

    triggerFileDownload(
      `website-audit-personal-data-${stamp}.csv`,
      buildPersonalExportCsv(settings),
      "text/csv;charset=utf-8"
    );
    onNotify("success", "Personal settings archive exported (CSV).");
  }

  function handleClearLocalCache() {
    if (typeof window === "undefined") return;
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key.startsWith("wa_draft") || key.startsWith("wa_scan_draft")) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      window.localStorage.removeItem(key);
    }
    onNotify(
      "info",
      keysToDelete.length > 0
        ? `Cleared ${keysToDelete.length} cached draft entr${keysToDelete.length === 1 ? "y" : "ies"}.`
        : "Local draft cache is already clean."
    );
  }

  async function handleRefreshLogs() {
    setRefreshingLogs(true);
    try {
      await onRefreshAuditLog();
    } finally {
      setRefreshingLogs(false);
    }
  }

  const filteredLogs = privacy.recentActivity.filter((entry) => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return true;
    return `${entry.action} ${entry.resourceType} ${entry.actorEmail}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      {/* 1. Data Portability & Local Cache */}
      <SettingCard
        id="setting-privacy-export"
        title="Data Export & Local Cache"
        description="Download a portable copy of your operator preferences and activity, or purge local browser drafts."
        highlighted={highlightedAnchorId === "setting-privacy-export"}
      >
        <div className="divide-y divide-subtle">
          <div className="pb-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-ink-primary">
                Export personal data archive
              </div>
              <p className="text-[12.5px] text-ink-muted">
                Excludes hashed credentials, MFA secrets, and raw API key material.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => handleExport("json")}>
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export JSON
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => handleExport("csv")}>
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export CSV
              </Button>
            </div>
          </div>

          <div className="pt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-ink-primary">
                Clear local draft cache
              </div>
              <p className="text-[12.5px] text-ink-muted">
                Removes saved scan wizard drafts from browser storage without ending your session.
              </p>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={handleClearLocalCache}>
              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
              Clear local cache
            </Button>
          </div>
        </div>
      </SettingCard>

      {/* 2. Telemetry, Cookies & Activity Audit Log */}
      <SettingCard
        id="setting-privacy-audit"
        title="Cookies, Telemetry & Activity Log"
        description="Manage optional diagnostics consent and inspect recent security events on your account."
        highlighted={highlightedAnchorId === "setting-privacy-audit"}
        headerAction={
          <Badge tone="verified">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Essential Auth Active
          </Badge>
        }
      >
        <div className="divide-y divide-subtle">
          <ToggleRow
            label="Essential authentication & CSRF cookies"
            description="Strictly necessary HttpOnly session and CSRF double-submit cookies."
            checked={privacy.sessionCookieConsent}
            disabled
            onCheckedChange={() => {}}
            badge={<Badge tone="neutral">Required</Badge>}
          />
          <ToggleRow
            label="Product telemetry"
            description="Share anonymized feature usage timing to improve console responsiveness."
            checked={privacy.telemetryOptIn}
            onCheckedChange={(checked) =>
              void onUpdatePrivacy({ ...privacy, telemetryOptIn: checked })
            }
          />
          <ToggleRow
            label="Sanitized crash diagnostics"
            description="Report unhandled UI exceptions with URL query strings stripped."
            checked={privacy.crashReportsOptIn}
            onCheckedChange={(checked) =>
              void onUpdatePrivacy({ ...privacy, crashReportsOptIn: checked })
            }
          />
        </div>

        <div className="pt-4 border-t border-subtle space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13.5px] font-medium text-ink-primary">
                Recent Account &amp; Workspace Activity
              </div>
              <p className="text-[12px] text-ink-muted">
                Immutable server-written security trail.{" "}
                <Link href="/dashboard/audit-logs" className="text-accent hover:underline">
                  View full audit log →
                </Link>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="search"
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder="Filter actions..."
                aria-label="Filter recent audit activity"
                className="h-8 px-2.5 rounded-[6px] bg-code border border-strong text-[12.5px] text-ink-primary placeholder:text-ink-placeholder w-40"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={refreshingLogs}
                onClick={() => void handleRefreshLogs()}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Refresh
              </Button>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <p className="text-[13px] text-ink-muted py-2">
              No matching audit log events recorded in this window.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-[6px] border border-subtle">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead className="bg-rail border-b border-subtle text-ink-muted">
                  <tr>
                    <th className="py-2 px-3 font-medium">Action</th>
                    <th className="py-2 px-3 font-medium">Resource</th>
                    <th className="py-2 px-3 font-medium">Timestamp (UTC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {filteredLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-elevated/40">
                      <td className="py-2 px-3 font-mono text-ink-primary">{entry.action}</td>
                      <td className="py-2 px-3 text-ink-secondary">{entry.resourceType}</td>
                      <td className="py-2 px-3 font-mono text-ink-muted">
                        {formatDateUtc(entry.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SettingCard>
    </div>
  );
}
