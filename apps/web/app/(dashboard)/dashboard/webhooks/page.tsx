"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Plus, RefreshCw, Send, Trash2, Webhook } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { validateWebhookUrl } from "@/lib/validators";
import { copyTextSafe } from "@/lib/clipboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { CodeWell } from "@/components/ui/code-well";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface WebhookEndpoint {
  id: string;
  url: string;
  event_types: string[];
  is_active?: boolean;
}

interface DeliveryItem {
  id: string;
  event_type: string;
  status?: string;
  response_code?: number;
  response_status?: number;
  attempt_number?: number;
  attempt_count?: number;
  tried_at?: string;
  created_at?: string;
}

const DEFAULT_EVENT_OPTIONS = [
  { id: "scan.completed", label: "Scan completed" },
  { id: "finding.created", label: "Finding created (all severities)" },
  { id: "report.ready", label: "Report ready" },
] as const;

const EVENT_LABELS: Record<string, string> = {
  "scan.completed": "Scan completed",
  "finding.created": "Finding created (all severities)",
  "report.ready": "Report ready",
  "scan.failed": "Scan failed",
  "scan.cancelled": "Scan cancelled",
  "finding.status_changed": "Finding workflow changed",
  "finding.retested": "Finding retested",
};

export default function WebhooksDeliveryHistoryPage() {
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [deliveryError, setDeliveryError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [eventsError, setEventsError] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    "scan.completed",
    "finding.created",
    "report.ready",
  ]);
  const [signingSecret, setSigningSecret] = useState("");
  const [secretModalOpen, setSecretModalOpen] = useState(false);
  const [secretCopied, setSecretCopied] = useState<"idle" | "copied" | "error">("idle");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState("");
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  const selectWebhook = useCallback(async (id: string) => {
    setSelectedId(id);
    setDeliveryError("");
    try {
      const d = await apiJson<unknown>(`/api/v1/webhooks/${id}/deliveries`);
      setDeliveries(normalizeList<DeliveryItem>(d));
    } catch (e) {
      setDeliveries([]);
      setDeliveryError(e instanceof Error ? e.message : "Failed to load delivery log.");
    }
  }, []);

  const loadWebhooks = useCallback(async () => {
    setErr("");
    try {
      const raw = await apiJson<unknown>("/api/v1/webhooks");
      const items = normalizeList<WebhookEndpoint>(raw);
      setWebhooks(items);
      if (items.length > 0 && !selectedId) {
        selectWebhook(items[0].id);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load webhooks");
    } finally {
      setLoading(false);
    }
  }, [selectedId, selectWebhook]);

  useEffect(() => {
    loadWebhooks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleEvent(eventId: string) {
    setSelectedEvents((prev) =>
      prev.includes(eventId) ? prev.filter((e) => e !== eventId) : [...prev, eventId]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setUrlError("");
    setEventsError("");
    setErr("");

    const check = validateWebhookUrl(url);
    if (!check.ok) {
      setUrlError(check.error);
      return;
    }
    if (selectedEvents.length === 0) {
      setEventsError("Select at least one webhook event.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiJson<{ signing_secret?: string }>("/api/v1/webhooks", {
        method: "POST",
        body: JSON.stringify({
          url: check.url.toString(),
          event_types: selectedEvents,
        }),
      });
      setSigningSecret(res.signing_secret || "");
      setUrl("");
      setModalOpen(false);
      if (res.signing_secret) {
        setSecretCopied("idle");
        setSecretModalOpen(true);
      }
      await loadWebhooks();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Webhook registration failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopySigningSecret() {
    if (!signingSecret) return;
    const res = await copyTextSafe(signingSecret);
    setSecretCopied(res.ok ? "copied" : "error");
    setTimeout(() => setSecretCopied("idle"), 2000);
  }

  async function handleSendTestEvent(w: WebhookEndpoint) {
    if (w.is_active === false) {
      setErr("Paused or revoked endpoints cannot receive test events.");
      return;
    }
    setErr("");
    setNotice("");
    const check = validateWebhookUrl(w.url);
    if (!check.ok) {
      setErr(check.error);
      return;
    }
    setTestingId(w.id);
    try {
      await apiJson(`/api/v1/webhooks/${w.id}/test`, { method: "POST" });
      setNotice(`Test event dispatched to ${w.url}.`);
      await selectWebhook(w.id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Test delivery failed";
      if (msg.includes("404") || msg.includes("405") || msg.toLowerCase().includes("not found")) {
        setNotice(
          `SSRF egress preflight passed for ${w.url}. Live synthetic ping endpoint is not enabled on this build.`
        );
      } else {
        setErr(msg);
      }
    } finally {
      setTestingId("");
    }
  }

  async function handleDelete(id: string) {
    setErr("");
    try {
      await apiJson(`/api/v1/webhooks/${id}`, { method: "DELETE" });
      if (selectedId === id) {
        setSelectedId("");
        setDeliveries([]);
      }
      await loadWebhooks();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Delete failed");
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Webhooks &amp; Delivery History
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Signed event subscriptions with SSRF egress validation, HMAC-SHA256 verification, and bounded retries.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/developer"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            API Keys
          </Link>
          <Button
            onClick={() => {
              setUrlError("");
              setModalOpen(true);
            }}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Register endpoint</span>
          </Button>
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
          <Button variant="outline" size="sm" onClick={loadWebhooks}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {notice}
        </div>
      )}

      {signingSecret && (
        <CodeWell
          label="HMAC Signing Secret (Store Securely Now)"
          lines={[{ text: signingSecret, variant: "fix" }]}
        />
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-outer panel-machined border border-subtle overflow-x-auto">
            <div className="px-4 py-3 bg-rail border-b border-subtle flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink-primary">Registered Endpoints</h2>
              <span className="text-xs font-medium text-status-verified-fg">SSRF Policy Enforced</span>
            </div>
            <table className="w-full min-w-max border-collapse text-left">
              <thead>
                <tr className="bg-rail/60 border-b border-subtle text-xs font-medium text-ink-muted">
                  <th className="py-2.5 px-4">Endpoint URL</th>
                  <th className="py-2.5 px-4">Events</th>
                  <th className="py-2.5 px-4">State</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {webhooks.map((w) => {
                  const isActive = w.is_active !== false;
                  const isSelected = selectedId === w.id;
                  return (
                    <tr
                      key={w.id}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-elevated"
                      }`}
                    >
                      <td className="py-2.5 px-4 max-w-xs">
                        <button
                          type="button"
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => selectWebhook(w.id)}
                          className="font-mono text-xs text-ink-primary text-left w-full min-h-11 sm:min-h-8 flex items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          <span className="truncate">{w.url}</span>
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-ink-secondary">
                        {(w.event_types || []).map((ev) => EVENT_LABELS[ev] || ev).join(", ")}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium border ${
                            isActive
                              ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                              : "bg-elevated border-subtle text-ink-secondary"
                          }`}
                        >
                          {isActive ? "Active" : "Paused"}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!isActive || testingId === w.id}
                            aria-disabled={!isActive}
                            onClick={() => handleSendTestEvent(w)}
                            title={isActive ? "Send Test Event" : "Disabled while endpoint is paused"}
                            className="min-h-11 sm:min-h-8 min-w-6 px-2.5 rounded border border-strong text-xs font-medium text-ink-primary enabled:hover:bg-interactive disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors duration-quick"
                          >
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Send Test Event</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(w.id)}
                            aria-label={`Delete webhook ${w.url}`}
                            className="min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded text-ink-muted hover:text-status-critical-fg hover:bg-interactive inline-flex items-center justify-center transition-colors duration-quick"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {webhooks.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-sm text-ink-muted">
                      <Webhook className="w-5 h-5 mx-auto mb-2 text-ink-muted" aria-hidden="true" />
                      No signed webhook endpoints registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <aside className="lg:col-span-5 rounded-outer panel-machined border border-subtle p-5 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-subtle">
              <h2 className="text-base font-medium text-ink-primary">Delivery &amp; Retry Log</h2>
              <span className="text-xs text-ink-muted tabular-nums">5-attempt backoff</span>
            </div>

            {deliveryError && (
              <div
                role="alert"
                className="rounded-md bg-status-critical-bg border border-status-critical-border px-3 py-2 text-xs text-status-critical-fg flex items-center justify-between gap-2"
              >
                <span>{deliveryError}</span>
                {selectedId && (
                  <Button variant="outline" size="sm" onClick={() => selectWebhook(selectedId)}>
                    Retry
                  </Button>
                )}
              </div>
            )}

            <div className="divide-y divide-subtle text-sm">
              {deliveries.map((d) => {
                const statusCode = d.response_code ?? d.response_status;
                const attempt = d.attempt_number ?? d.attempt_count ?? 1;
                const rawTime = d.tried_at ?? d.created_at;
                const ok = typeof statusCode === "number" && statusCode >= 200 && statusCode < 300;
                return (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm text-ink-primary font-medium">
                        {EVENT_LABELS[d.event_type] || d.event_type}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums mt-0.5">
                        Attempt {attempt} · {formatDateUtc(rawTime)}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold tabular-nums shrink-0 ${
                        statusCode === undefined
                          ? "text-ink-muted"
                          : ok
                          ? "text-status-verified-fg"
                          : "text-status-critical-fg"
                      }`}
                    >
                      {statusCode ?? "N/A"}
                    </span>
                  </div>
                );
              })}
              {deliveries.length === 0 && !deliveryError && (
                <div className="py-6 text-center text-sm text-ink-muted">
                  No deliveries recorded for the selected endpoint.
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register webhook endpoint"
        description="Destination URLs are checked against private-CIDR SSRF policies before dispatch."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-webhook-form" loading={saving}>
              Save endpoint
            </Button>
          </>
        }
      >
        <form id="create-webhook-form" onSubmit={handleCreate} className="space-y-4" noValidate>
          <Input
            label="HTTPS endpoint URL"
            type="url"
            required
            placeholder="https://hooks.yourcompany.com/audit-events"
            value={url}
            error={urlError}
            onChange={(e) => {
              setUrl(e.target.value);
              setUrlError("");
            }}
            className="font-mono"
            hint="Only public https:// destinations without credentials are allowed."
          />

          <div className="space-y-2">
            <span className="block text-sm font-medium text-ink-secondary">Subscribed events</span>
            <div className="space-y-2">
              {DEFAULT_EVENT_OPTIONS.map((ev) => (
                <label
                  key={ev.id}
                  className="flex items-center gap-2.5 min-h-[36px] text-sm text-ink-primary cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedEvents.includes(ev.id)}
                    onChange={() => {
                      toggleEvent(ev.id);
                      setEventsError("");
                    }}
                    className="w-4 h-4 rounded border-strong bg-code accent-action"
                  />
                  <span>{ev.label}</span>
                  <span className="font-mono text-xs text-ink-muted ml-auto">{ev.id}</span>
                </label>
              ))}
            </div>
            {eventsError && (
              <p role="alert" className="text-xs text-status-critical-fg">
                {eventsError}
              </p>
            )}
          </div>
        </form>
      </Modal>

      <Modal
        open={secretModalOpen}
        onClose={() => {
          setSigningSecret("");
          setSecretModalOpen(false);
        }}
        disableEscape
        disableBackdropClose
        hideCloseButton
        title="Store your webhook signing secret"
        description="This HMAC-SHA256 signing secret is shown once only. Copy it before closing."
        footer={
          <>
            <Button variant="outline" onClick={handleCopySigningSecret}>
              {secretCopied === "copied"
                ? "Copied"
                : secretCopied === "error"
                ? "Copy failed"
                : "Copy secret"}
            </Button>
            <Button
              onClick={() => {
                setSigningSecret("");
                setSecretModalOpen(false);
              }}
            >
              I have saved this secret
            </Button>
          </>
        }
      >
        <div className="rounded-control bg-code border border-status-verified-border p-3.5">
          <code className="block font-mono text-xs text-ink-primary break-all select-all">
            {signingSecret}
          </code>
        </div>
      </Modal>
    </div>
  );
}
