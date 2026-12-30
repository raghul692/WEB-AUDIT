"use client";

import React, { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarClock, Plus, RefreshCw, Trash2 } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { MetricStrip } from "@/components/ui/metric-strip";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface ScheduleRecord {
  id: string;
  target_id: string;
  name: string;
  cron_expression: string;
  timezone: string;
  mode: string;
  profile_name: string;
  enabled: boolean;
  next_run_at: string | null;
}

interface TargetOption {
  id: string;
  domain: string;
  url: string;
  verified: boolean;
}

const CRON_PRESETS = [
  { label: "Daily 03:00", cron: "0 3 * * *" },
  { label: "Every 6h", cron: "0 */6 * * *" },
  { label: "Weekly Mon", cron: "0 2 * * 1" },
  { label: "Hourly", cron: "0 * * * *" },
] as const;

export default function RecurringSchedulesPage() {
  const targetSelectId = useId();
  const modeSelectId = useId();

  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newTargetId, setNewTargetId] = useState("");
  const [newCron, setNewCron] = useState("0 3 * * *");
  const [newMode, setNewMode] = useState<"public" | "deep">("public");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [schRes, tgtRes] = await Promise.all([
        apiJson<unknown>("/api/v1/schedules"),
        apiJson<unknown>("/api/v1/targets?limit=50"),
      ]);
      const schList = normalizeList<ScheduleRecord>(schRes);
      const tgtList = normalizeList<TargetOption>(tgtRes);
      setSchedules(schList);
      setTargets(tgtList);
      setSelectedId((prev) =>
        schList.some((s) => s.id === prev) ? prev : schList[0]?.id ?? ""
      );
      if (tgtList.length > 0) {
        setNewTargetId((prev) => prev || tgtList[0].id);
      }
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load recurring schedules.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const targetById = new Map(targets.map((t) => [t.id, t]));
  const selected = schedules.find((s) => s.id === selectedId) || schedules[0] || null;
  const selectedTarget = selected ? targetById.get(selected.target_id) : undefined;
  const modalTarget = targetById.get(newTargetId);
  const activeCount = schedules.filter((s) => s.enabled).length;
  const pausedCount = schedules.length - activeCount;

  async function toggleEnabled(item: ScheduleRecord) {
    setTogglingId(item.id);
    setError("");
    setMsg("");
    try {
      const updated = await apiJson<ScheduleRecord>(`/api/v1/schedules/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      setSchedules((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
      setMsg(`Schedule "${item.name}" ${updated.enabled ? "resumed" : "paused"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update schedule.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(item: ScheduleRecord) {
    setDeletingId(item.id);
    setError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/schedules/${item.id}`, { method: "DELETE" });
      setSchedules((prev) => prev.filter((s) => s.id !== item.id));
      if (selectedId === item.id) setSelectedId("");
      setMsg(`Deleted schedule "${item.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete schedule.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newTargetId) return;
    setSaving(true);
    setError("");
    setMsg("");
    try {
      const created = await apiJson<{ id: string }>("/api/v1/schedules", {
        method: "POST",
        body: JSON.stringify({
          target_id: newTargetId,
          name: newName.trim(),
          cron_expression: newCron.trim() || "0 3 * * *",
          timezone: "UTC",
          mode: newMode,
          profile_name: newMode === "deep" ? "deep-authorized" : "public-standard",
          enabled: true,
        }),
      });
      setNewName("");
      setModalOpen(false);
      setMsg("Recurring schedule saved and queued for Celery Beat.");
      await loadAll();
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create schedule.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recurring schedules"
        subtitle="Automated UTC cron scan cadences evaluated every 5 minutes by Celery Beat across registered targets."
        badge="UTC cron"
        syncedAt={syncedAt}
        refreshing={loading}
        onRefresh={() => void loadAll()}
        actions={
          <Button onClick={() => setModalOpen(true)} disabled={targets.length === 0}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New schedule</span>
          </Button>
        }
      />

      <MetricStrip
        ariaLabel="Schedule summary"
        columns={3}
        items={[
          { label: "Total Schedules", value: schedules.length, hint: "Across registered targets" },
          {
            label: "Active Cadences",
            value: activeCount,
            tone: "verified",
            hint: "Dispatched automatically on due UTC tick",
          },
          {
            label: "Paused",
            value: pausedCount,
            tone: pausedCount > 0 ? "warning" : "neutral",
            hint: "Skipped until resumed",
          },
        ]}
      />

      {error && (
        <div
          role="alert"
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadAll()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {msg && (
        <div
          role="status"
          className="rounded-control bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {msg}
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : schedules.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No recurring schedules configured"
          description={
            targets.length === 0
              ? "Register a target in a Project before creating a recurring audit schedule."
              : "Create a cron schedule to run automated bounded audits on a target."
          }
          action={
            targets.length === 0 ? (
              <Link
                href="/dashboard/targets"
                className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center hover:bg-action-hover"
              >
                Open Targets
              </Link>
            ) : (
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Create first schedule</span>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-outer panel-machined border border-subtle overflow-x-auto">
            <table className="w-full min-w-max border-collapse text-left">
              <thead>
                <tr className="bg-rail border-b border-subtle text-xs font-medium text-ink-muted">
                  <th className="py-2.5 px-4">Schedule &amp; target</th>
                  <th className="py-2.5 px-4">Cron (UTC)</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle text-sm">
                {schedules.map((s) => {
                  const isSelected = selected?.id === s.id;
                  const tgt = targetById.get(s.target_id);
                  return (
                    <tr
                      key={s.id}
                      className={`transition-colors duration-quick ${
                        isSelected ? "bg-interactive" : "hover:bg-elevated/70"
                      }`}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => setSelectedId(s.id)}
                          className="text-left w-full min-h-11 sm:min-h-8 flex flex-col justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          <span className="font-medium text-ink-primary">{s.name}</span>
                          <span className="text-xs text-ink-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono">{tgt?.domain || s.target_id.slice(0, 8)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{s.mode}</span>
                          </span>
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-ink-secondary">{s.cron_expression}</td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-tag border ${
                            s.enabled
                              ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                              : "bg-code border-subtle text-ink-muted"
                          }`}
                        >
                          {s.enabled ? "Active" : "Paused"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {selected && (
            <aside className="lg:col-span-5 rounded-outer panel-machined border border-subtle overflow-hidden">
              <div className="px-5 py-3.5 bg-rail border-b border-subtle flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-accent">
                  <CalendarClock className="w-4 h-4" aria-hidden="true" />
                  <span className="text-xs font-semibold text-ink-primary">Schedule inspector</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  loading={deletingId === selected.id}
                  onClick={() => void handleDelete(selected)}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </Button>
              </div>

              <div className="p-5 space-y-4">
                <h2 className="text-base font-semibold text-ink-primary">{selected.name}</h2>

                <div className="divide-y divide-subtle text-sm">
                  <div className="py-2.5 flex justify-between gap-3">
                    <span className="text-ink-muted">Target</span>
                    <span className="font-mono text-xs text-ink-primary break-all text-right">
                      {selectedTarget?.url || selected.target_id}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-3">
                    <span className="text-ink-muted">Cron</span>
                    <span className="font-mono text-xs text-ink-primary text-right">
                      {selected.cron_expression} ({selected.timezone})
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-3">
                    <span className="text-ink-muted">Profile</span>
                    <span className="text-xs text-ink-secondary text-right">{selected.profile_name}</span>
                  </div>
                  <div className="py-2.5 flex justify-between gap-3">
                    <span className="text-ink-muted">Next dispatch</span>
                    <span className="text-xs text-ink-primary tabular-nums text-right">
                      {selected.enabled ? formatDateUtc(selected.next_run_at) : "Paused"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    href={`/dashboard/scan-setup?target_id=${encodeURIComponent(selected.target_id)}`}
                    className="flex-1 min-h-11 sm:min-h-9 rounded-control bg-action text-action-ink text-sm font-semibold inline-flex items-center justify-center hover:bg-action-hover transition-colors duration-quick px-3.5"
                  >
                    Run now
                  </Link>
                  <Button
                    variant="outline"
                    loading={togglingId === selected.id}
                    onClick={() => void toggleEnabled(selected)}
                  >
                    {selected.enabled ? "Pause schedule" : "Resume schedule"}
                  </Button>
                </div>
              </div>
            </aside>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create recurring schedule"
        description="Configure an automated UTC cron audit cadence on a registered target."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-schedule-form" loading={saving}>
              Save schedule
            </Button>
          </>
        }
      >
        <form id="create-schedule-form" onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Schedule name"
            required
            placeholder="Nightly Security Baseline"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <div className="space-y-1.5">
            <label htmlFor={targetSelectId} className="block text-sm font-medium text-ink-secondary">
              Target
            </label>
            <select
              id={targetSelectId}
              value={newTargetId}
              onChange={(e) => setNewTargetId(e.target.value)}
              className="w-full h-9 px-3 rounded-control bg-code border border-strong text-xs font-mono text-ink-primary"
              required
            >
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.domain} ({t.verified ? "Verified" : "Public only"})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Input
              label="Cron expression (UTC)"
              required
              placeholder="0 3 * * *"
              hint="Standard 5-field cron evaluated in UTC."
              value={newCron}
              onChange={(e) => setNewCron(e.target.value)}
              className="font-mono"
            />
            <div className="flex flex-wrap gap-1.5">
              {CRON_PRESETS.map((preset) => (
                <button
                  key={preset.cron}
                  type="button"
                  onClick={() => setNewCron(preset.cron)}
                  className={`px-2 py-1 rounded-tag border text-[11px] font-medium transition-colors duration-quick ${
                    newCron === preset.cron
                      ? "bg-accent-soft border-accent-border text-accent"
                      : "bg-rail border-subtle text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={modeSelectId} className="block text-sm font-medium text-ink-secondary">
              Scan mode
            </label>
            <select
              id={modeSelectId}
              value={newMode}
              onChange={(e) => setNewMode(e.target.value as "public" | "deep")}
              className="w-full h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary"
            >
              <option value="public">Public (bounded passive &amp; browser checks)</option>
              <option value="deep">Deep (requires verified domain &amp; feature flag)</option>
            </select>
            {newMode === "deep" && modalTarget && !modalTarget.verified && (
              <p className="text-xs text-status-medium-fg">
                {modalTarget.domain} is unverified. Verify DNS TXT or .well-known before deep runs execute.
              </p>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
}
