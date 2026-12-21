"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiJson } from "@/lib/api-client";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export default function ProjectSettingsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("active");
  const [retentionDays, setRetentionDays] = useState("90");
  const [saving, setSaving] = useState(false);
  const [archiveModal, setArchiveModal] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadSettings = useCallback(async () => {
    setErr("");
    try {
      const p = await apiJson<{ name: string; description?: string; status: string }>(
        `/api/v1/projects/${projectId}`
      );
      setName(p.name || "");
      setDescription(p.description || "");
      setStatus(p.status || "active");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load project settings.");
    }
  }, [projectId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      await apiJson(`/api/v1/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), description: description.trim(), status }),
      });
      setMsg("Project settings updated.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update project settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    setSaving(true);
    setErr("");
    try {
      await apiJson(`/api/v1/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "archived" }),
      });
      setStatus("archived");
      setArchiveModal(false);
      setMsg("Project archived. Existing frozen reports remain readable.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Archive action failed.");
    } finally {
      setSaving(false);
    }
  }

  const subnav = buildProjectSubnav(projectId);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/dashboard/projects/${projectId}`}
              className="text-xs text-ink-secondary hover:text-ink-primary"
            >
              ← Back to Project
            </Link>
            <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-muted">
              Project-scoped
            </span>
          </div>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
            Project settings
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5">
            Manage project identity, evidence retention window, and archive freeze controls.
          </p>
        </div>
        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {err && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{err}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadSettings()}>
            Retry
          </Button>
        </div>
      )}
      {msg && (
        <div
          className="rounded-control bg-status-verified-bg border border-status-verified-border px-4 py-3 text-sm text-status-verified-fg"
          role="status"
        >
          {msg}
        </div>
      )}

      <div className="max-w-2xl space-y-6">
        <form
          onSubmit={handleSave}
          className="rounded-inner bg-sheet border border-subtle p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-ink-primary">General</h2>
          <Input
            label="Project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              Save general settings
            </Button>
          </div>
        </form>

        <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-3">
          <h2 className="text-base font-semibold text-ink-primary">Evidence &amp; retention</h2>
          <p className="text-xs text-ink-secondary">
            Control how long sanitized artifacts and frozen reports remain accessible before cryptographic erasure.
          </p>
          <div
            role="tablist"
            aria-label="Evidence retention period"
            className="inline-flex p-0.5 rounded-control bg-code border border-subtle"
          >
            {(["30", "90", "365"] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={retentionDays === d}
                onClick={() => setRetentionDays(d)}
                className={`h-8 min-h-11 sm:min-h-8 px-3 rounded-tag text-xs tabular-nums transition-colors duration-quick ${
                  retentionDays === d
                    ? "bg-interactive text-ink-primary font-medium"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                {d} days
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-inner bg-sheet border border-status-critical-border p-5 space-y-4">
          <h2 className="text-base font-semibold text-ink-primary">Archive &amp; freeze</h2>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-ink-primary">Archive project</div>
              <p className="text-xs text-ink-secondary mt-0.5">
                Pause new dispatches while keeping existing frozen PDF reports read-only. Current status:{" "}
                <span className="text-ink-primary font-medium capitalize">{status}</span>
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              disabled={status === "archived"}
              onClick={() => setArchiveModal(true)}
            >
              {status === "archived" ? "Archived" : "Archive project"}
            </Button>
          </div>
        </section>
      </div>

      <Modal
        open={archiveModal}
        onClose={() => setArchiveModal(false)}
        title="Confirm project archive freeze"
        description="New scans on this project will be blocked until reactivated. Existing frozen reports and audit logs remain preserved."
        footer={
          <>
            <Button variant="outline" onClick={() => setArchiveModal(false)}>
              Cancel
            </Button>
            <Button variant="destructive" loading={saving} onClick={() => void handleArchive()}>
              Archive project
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary">
          Project <strong className="text-ink-primary">{name}</strong> will enter read-only freeze mode.
        </p>
      </Modal>
    </div>
  );
}
