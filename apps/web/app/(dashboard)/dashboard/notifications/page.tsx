"use client";

import React, { useState } from "react";
import { Bell, Mail, Webhook } from "lucide-react";
import { NOTIFICATIONS_INBOX_PREVIEW } from "@/data/governance-preview";
import { PreviewBanner } from "@/components/preview-banner";
import { Tabs } from "@/components/ui/tabs";

type ChannelFilter = "all" | "In-app" | "Email" | "Webhook" | "Slack";
type StatusFilter = "all" | "delivered" | "retrying" | "failed";

const CHANNEL_TABS = [
  { value: "all" as const, label: "All channels" },
  { value: "In-app" as const, label: "In-app" },
  { value: "Email" as const, label: "Email" },
  { value: "Webhook" as const, label: "Webhook" },
  { value: "Slack" as const, label: "Slack" },
];

export default function NotificationsInboxPage() {
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");

  const visible = NOTIFICATIONS_INBOX_PREVIEW.filter((item) => {
    if (channel !== "all" && item.channel !== channel) return false;
    if (status !== "all" && item.status !== status) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight">
            Notifications Inbox &amp; Delivery Log
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Audit scan alerts, domain-proof expiry notices, webhook retries, and report dispatch status.
          </p>
        </div>
        <select
          aria-label="Filter notifications by delivery status"
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className="h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary"
        >
          <option value="all">All statuses</option>
          <option value="delivered">Delivered</option>
          <option value="retrying">Retrying</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      <PreviewBanner />

      <Tabs
        ariaLabel="Filter notifications by channel"
        idPrefix="notif-channel"
        options={CHANNEL_TABS}
        value={channel}
        onChange={setChannel}
      />

      <div className="rounded-inner bg-sheet border border-subtle divide-y divide-subtle">
        {visible.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No notifications match this channel and status filter.
          </div>
        ) : (
          visible.map((item) => (
            <div key={item.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
              <div className="flex items-start gap-3 min-w-0">
                {item.channel === "Email" ? (
                  <Mail className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
                ) : item.channel === "Webhook" ? (
                  <Webhook className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Bell className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
                )}
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-ink-primary font-semibold">{item.template}</span>
                    <span className="px-1.5 py-0.5 rounded-tag bg-elevated border border-subtle text-ink-secondary">{item.channel}</span>
                  </div>
                  <p className="text-ink-secondary">{item.summary}</p>
                  <p className="text-ink-muted font-mono">To: {item.recipient}</p>
                </div>
              </div>
              <div className="text-right space-y-1 shrink-0">
                <span
                  className={`inline-block px-2 py-0.5 rounded-tag border font-medium capitalize ${
                    item.status === "delivered"
                      ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                      : item.status === "retrying"
                      ? "bg-status-medium-bg border-status-medium-border text-status-medium-fg"
                      : "bg-status-critical-bg border-status-critical-border text-status-critical-fg"
                  }`}
                >
                  {item.status}
                </span>
                <div className="text-ink-muted tabular-nums">{item.timestampUtc}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
