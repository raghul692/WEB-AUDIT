"use client";

import React from "react";
import { BellOff, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SettingCard } from "../components/setting-card";
import { ToggleRow } from "../components/toggle-row";
import type { NotificationChannelState, NotificationMatrix } from "../types";

export interface NotificationsTabProps {
  readonly notifications: NotificationMatrix;
  readonly highlightedAnchorId?: string | null;
  readonly onUpdateNotifications: (next: NotificationMatrix) => Promise<void>;
}

type MatrixRowKey = "securityAlerts" | "productUpdates" | "workspaceActivity";
type ChannelKey = keyof NotificationChannelState;

const MATRIX_ROWS: readonly {
  readonly key: MatrixRowKey;
  readonly label: string;
  readonly description: string;
}[] = [
  {
    key: "securityAlerts",
    label: "Security Alerts",
    description: "Confirmed critical findings, new sign-in sessions, and MFA changes",
  },
  {
    key: "workspaceActivity",
    label: "Workspace Activity",
    description: "Completed scans, CI/CD gate failures, and team role updates",
  },
  {
    key: "productUpdates",
    label: "Product Updates",
    description: "New audit engine releases, rule packs, and platform changelogs",
  },
];

const CHANNELS: readonly { key: ChannelKey; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "inApp", label: "In-App" },
  { key: "push", label: "Push" },
];

export function NotificationsTab({
  notifications,
  highlightedAnchorId,
  onUpdateNotifications,
}: NotificationsTabProps) {
  function toggleMatrixCell(row: MatrixRowKey, channel: ChannelKey) {
    const current = notifications[row];
    void onUpdateNotifications({
      ...notifications,
      [row]: {
        ...current,
        [channel]: !current[channel],
      },
    });
  }

  function applyPauseDuration(hours: number | null) {
    const untilIso =
      hours === null ? null : new Date(Date.now() + hours * 3600 * 1000).toISOString();
    void onUpdateNotifications({
      ...notifications,
      pauseAll: {
        ...notifications.pauseAll,
        enabled: true,
        untilIso,
      },
    });
  }

  const isPaused = notifications.pauseAll.enabled;

  return (
    <div className="space-y-5">
      {/* 1. Granular Delivery Matrix */}
      <SettingCard
        id="setting-notif-matrix"
        title="Notification Delivery Matrix"
        description="Choose exactly which channels receive alerts. Updates apply immediately with optimistic sync."
        highlighted={highlightedAnchorId === "setting-notif-matrix"}
        headerAction={
          isPaused ? (
            <Badge tone="amber">
              <BellOff className="w-3 h-3" aria-hidden="true" />
              All Paused
            </Badge>
          ) : undefined
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-subtle">
                <th className="py-2 pr-4 text-[12px] font-semibold uppercase tracking-wider text-ink-muted">
                  Event Category
                </th>
                {CHANNELS.map((ch) => (
                  <th
                    key={ch.key}
                    className="py-2 px-3 text-center text-[12px] font-semibold uppercase tracking-wider text-ink-muted w-24"
                  >
                    {ch.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {MATRIX_ROWS.map((row) => {
                const state = notifications[row.key];
                return (
                  <tr key={row.key}>
                    <td className="py-3.5 pr-4 align-top">
                      <div className="text-[13.5px] font-medium text-ink-primary">{row.label}</div>
                      <p className="text-[12px] text-ink-muted mt-0.5">{row.description}</p>
                    </td>
                    {CHANNELS.map((ch) => {
                      const checked = state[ch.key];
                      return (
                        <td key={ch.key} className="py-3.5 px-3 text-center align-middle">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={checked}
                            aria-label={`${row.label} via ${ch.label}`}
                            onClick={() => toggleMatrixCell(row.key, ch.key)}
                            className={cn(
                              "relative inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-quick",
                              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                              checked
                                ? "bg-action border-action"
                                : "bg-code border-strong hover:border-ink-muted"
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "inline-block h-4 w-4 rounded-full transition-transform duration-quick",
                                checked
                                  ? "translate-x-[22px] bg-action-ink"
                                  : "translate-x-[3px] bg-ink-secondary"
                              )}
                            />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="pt-3 border-t border-subtle flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[13.5px] font-medium text-ink-primary">Scan summary digest</div>
            <p className="text-[12px] text-ink-muted">Batch completed audit scores into a single summary.</p>
          </div>
          <select
            aria-label="Scan summary digest cadence"
            value={notifications.scanDigestCadence}
            onChange={(e) =>
              void onUpdateNotifications({
                ...notifications,
                scanDigestCadence: e.target.value as NotificationMatrix["scanDigestCadence"],
              })
            }
            className="h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13px] text-ink-primary"
          >
            <option value="realtime">Real-time per scan</option>
            <option value="daily">Daily digest</option>
            <option value="weekly">Weekly digest</option>
            <option value="off">Off</option>
          </select>
        </div>
      </SettingCard>

      {/* 2. Pause All & Quiet Hours */}
      <SettingCard
        id="setting-notif-pause"
        title="Pause & Quiet Hours Schedule"
        description="Temporarily silence non-critical workspace alerts or set a recurring daily quiet window."
        highlighted={highlightedAnchorId === "setting-notif-pause"}
        headerAction={<Clock className="w-4 h-4 text-ink-muted" aria-hidden="true" />}
      >
        <div className="divide-y divide-subtle">
          <div className="pb-4 space-y-3">
            <ToggleRow
              label="Pause all notifications"
              description={
                isPaused && notifications.pauseAll.untilIso
                  ? `Muted until ${new Date(notifications.pauseAll.untilIso).toLocaleString()}`
                  : "Mute email and push notifications until resumed or timer expires."
              }
              checked={isPaused}
              onCheckedChange={(checked) =>
                void onUpdateNotifications({
                  ...notifications,
                  pauseAll: {
                    ...notifications.pauseAll,
                    enabled: checked,
                    untilIso: checked ? notifications.pauseAll.untilIso : null,
                  },
                })
              }
            />

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-ink-muted mr-1">Quick pause:</span>
              {[
                { label: "1 hour", hours: 1 },
                { label: "4 hours", hours: 4 },
                { label: "24 hours", hours: 24 },
                { label: "Until resumed", hours: null },
              ].map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => applyPauseDuration(preset.hours)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="pt-4 space-y-3">
            <ToggleRow
              label="Recurring daily quiet hours"
              description="Suppress non-urgent notifications during off-duty hours in your profile timezone."
              checked={notifications.pauseAll.quietHoursEnabled}
              onCheckedChange={(checked) =>
                void onUpdateNotifications({
                  ...notifications,
                  pauseAll: {
                    ...notifications.pauseAll,
                    quietHoursEnabled: checked,
                  },
                })
              }
            />

            {notifications.pauseAll.quietHoursEnabled && (
              <div className="grid grid-cols-2 gap-3 max-w-xs">
                <label className="space-y-1 text-[12px] text-ink-secondary">
                  <span>Start time</span>
                  <input
                    type="time"
                    value={notifications.pauseAll.quietStart}
                    onChange={(e) =>
                      void onUpdateNotifications({
                        ...notifications,
                        pauseAll: { ...notifications.pauseAll, quietStart: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-[6px] bg-code border border-strong text-[13px] font-mono text-ink-primary"
                  />
                </label>
                <label className="space-y-1 text-[12px] text-ink-secondary">
                  <span>End time</span>
                  <input
                    type="time"
                    value={notifications.pauseAll.quietEnd}
                    onChange={(e) =>
                      void onUpdateNotifications({
                        ...notifications,
                        pauseAll: { ...notifications.pauseAll, quietEnd: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-[6px] bg-code border border-strong text-[13px] font-mono text-ink-primary"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      </SettingCard>
    </div>
  );
}
