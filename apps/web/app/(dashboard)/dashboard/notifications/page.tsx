"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Bell, Check, Mail, RefreshCw, Webhook } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TableRowsSkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";

interface NotificationRecord {
  id: string;
  channel: string;
  event_type: string;
  title: string;
  body: string;
  delivery_status: string;
  read_at: string | null;
  created_at: string;
}

type ChannelFilter = "all" | "in_app" | "email" | "webhook";
type StatusFilter = "all" | "delivered" | "retrying" | "failed";

const CHANNEL_TABS = [
  { value: "all" as const, label: "All channels" },
  { value: "in_app" as const, label: "In-app" },
  { value: "email" as const, label: "Email" },
  { value: "webhook" as const, label: "Webhook" },
];

export default function NotificationsInboxPage() {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = unreadOnly ? "?unread_only=true&limit=100" : "?limit=100";
      const res = await apiJson<unknown>(`/api/v1/notifications${qs}`);
      setItems(normalizeList<NotificationRecord>(res));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function markRead(id: string) {
    setBusyId(id);
    setError("");
    try {
      const res = await apiJson<{ id: string; read_at: string }>(`/api/v1/notifications/${id}/read`, {
        method: "POST",
      });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: res.read_at } : n)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark notification as read.");
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    setBusyId("all");
    setError("");
    try {
      await apiJson("/api/v1/notifications/read-all", { method: "POST" });
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark all notifications read.");
    } finally {
      setBusyId(null);
    }
  }

  const visible = items.filter((item) => {
    const ch = (item.channel || "in_app").toLowerCase();
    const st = (item.delivery_status || "").toLowerCase();
    if (channel !== "all" && ch !== channel) return false;
    if (status !== "all" && st !== status) return false;
    return true;
  });

  const unreadCount = items.filter((i) => !i.read_at).length;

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
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer min-h-9 px-2">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
              className="w-4 h-4 rounded border-strong bg-code accent-action"
            />
            <span>Unread only ({unreadCount})</span>
          </label>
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
          <Button
            size="sm"
            variant="outline"
            disabled={unreadCount === 0 || busyId === "all"}
            onClick={() => void markAllRead()}
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            Mark all read
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadNotifications()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      <Tabs
        ariaLabel="Filter notifications by channel"
        idPrefix="notif-channel"
        options={CHANNEL_TABS}
        value={channel}
        onChange={setChannel}
      />

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications in this view"
          description="Scan completions, critical finding alerts, and domain verification expiry notices appear here automatically."
        />
      ) : (
        <div className="rounded-inner bg-sheet border border-subtle divide-y divide-subtle">
          {visible.map((item) => {
            const ch = (item.channel || "in_app").toLowerCase();
            return (
              <div key={item.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-3 min-w-0">
                  {ch === "email" ? (
                    <Mail className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
                  ) : ch === "webhook" ? (
                    <Webhook className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Bell className="w-4 h-4 text-accent mt-0.5 shrink-0" aria-hidden="true" />
                  )}
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-ink-primary">{item.title}</span>
                      <span className="font-mono text-[11px] text-ink-muted">{item.event_type}</span>
                      {!item.read_at && (
                        <span className="px-1.5 py-0.5 rounded-tag bg-accent-soft border border-accent-border text-accent text-[10px] font-semibold">
                          Unread
                        </span>
                      )}
                    </div>
                    {item.body && <p className="text-ink-secondary">{item.body}</p>}
                    <p className="text-ink-muted tabular-nums">
                      {ch} · {formatDateUtc(item.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle capitalize text-ink-secondary">
                    {item.delivery_status}
                  </span>
                  {!item.read_at && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={busyId === item.id}
                      onClick={() => void markRead(item.id)}
                    >
                      Mark read
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
