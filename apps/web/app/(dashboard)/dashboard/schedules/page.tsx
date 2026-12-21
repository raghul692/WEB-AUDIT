"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { INITIAL_SCHEDULES, ScheduleItem } from "@/data/demo-fixtures";

function toQuickUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function RecurringSchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>(INITIAL_SCHEDULES);
  const [selectedId, setSelectedId] = useState(INITIAL_SCHEDULES[0].id);
  const [modalOpen, setModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [newCadence, setNewCadence] = useState("Daily 03:00 UTC");

  const selected = schedules.find((s) => s.id === selectedId) || schedules[0];

  function togglePause(id: string) {
    setSchedules((prev) =>
      prev.map((s) => (s.id === id ? { ...s, active: !s.active } : s))
    );
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newTarget.trim()) return;
    const item: ScheduleItem = {
      id: `sch_${Date.now().toString().slice(-4)}`,
      name: newName.trim(),
      target: newTarget.trim(),
      mode: "Public Standard",
      cadence: newCadence.trim() || "Daily 03:00 UTC",
      blackout: "Sun 00:00–04:00 UTC",
      nextRun: "Scheduled",
      active: true,
    };
    setSchedules((prev) => [item, ...prev]);
    setSelectedId(item.id);
    setNewName("");
    setNewTarget("");
    setModalOpen(false);
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Recurring schedules
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Automated scan cadences with maintenance blackout windows across verified domains.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>New schedule</span>
        </Button>
      </section>

      <div className="rounded-md bg-sheet border border-subtle border-l-2 border-l-status-medium-fg px-4 py-2.5 text-sm text-ink-secondary">
        Scheduled runs are currently in interactive preview while automated cron persistence is being enabled. Use{" "}
        <Link href="/dashboard/scan-setup" className="min-h-[24px] inline-flex items-center text-accent hover:underline font-medium">
          Run now
        </Link>{" "}
        to start a live scan.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-lg border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                <th className="py-2.5 px-4">Schedule &amp; target</th>
                <th className="py-2.5 px-4">Cadence (UTC)</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {schedules.map((s) => {
                const isSelected = s.id === selected.id;
                return (
                  <tr
                    key={s.id}
                    className={`transition-colors duration-quick ${
                      isSelected ? "bg-interactive" : "hover:bg-elevated"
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
                          <span className="font-mono">{s.target}</span>
                          <span aria-hidden="true">·</span>
                          <span>{s.mode}</span>
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-ink-secondary">{s.cadence}</td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span className={s.active ? "text-status-verified-fg" : "text-ink-muted"}>
                        {s.active ? "Active" : "Paused"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <aside className="lg:col-span-5 rounded-lg bg-elevated border border-subtle p-5 space-y-4">
          <div className="flex items-center gap-2 text-accent">
            <CalendarClock className="w-4 h-4" aria-hidden="true" />
            <span className="section-label text-accent">Schedule Inspector</span>
          </div>
          <h2 className="text-base font-medium text-ink-primary">{selected.name}</h2>

          <div className="divide-y divide-subtle text-sm">
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-ink-muted">Target</span>
              <span className="font-mono text-xs text-ink-primary break-all text-right">{selected.target}</span>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-ink-muted">Cadence</span>
              <span className="font-mono text-xs text-ink-primary text-right">{selected.cadence}</span>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-ink-muted">Blackout window</span>
              <span className="text-xs text-ink-secondary tabular-nums text-right">{selected.blackout}</span>
            </div>
            <div className="py-2.5 flex justify-between gap-3">
              <span className="text-ink-muted">Next dispatch</span>
              <span className="text-xs text-ink-primary tabular-nums text-right">{selected.nextRun}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <Link
              href={`/dashboard/scan-setup?quick_url=${encodeURIComponent(toQuickUrl(selected.target))}`}
              className="flex-1 min-h-11 sm:min-h-9 rounded-md bg-action text-action-ink text-sm font-semibold inline-flex items-center justify-center hover:bg-action-hover transition-colors duration-quick px-3.5"
            >
              Run now
            </Link>
            <Button variant="outline" onClick={() => togglePause(selected.id)}>
              {selected.active ? "Pause schedule" : "Resume schedule"}
            </Button>
          </div>
        </aside>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create recurring schedule"
        description="Configure an automated audit cadence and maintenance blackout window."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-schedule-form">
              Save schedule
            </Button>
          </>
        }
      >
        <form id="create-schedule-form" onSubmit={handleCreate} className="space-y-4">
          <Input
            label="Schedule name"
            required
            placeholder="Nightly API Regression"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Input
            label="Target URL or hostname"
            required
            placeholder="https://app.yourcompany.com"
            value={newTarget}
            onChange={(e) => setNewTarget(e.target.value)}
            className="font-mono"
          />
          <Input
            label="Cadence (UTC)"
            required
            placeholder="Daily 03:00 UTC"
            value={newCadence}
            onChange={(e) => setNewCadence(e.target.value)}
            className="font-mono"
          />
        </form>
      </Modal>
    </div>
  );
}
