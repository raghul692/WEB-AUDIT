"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, FileArchive, RefreshCw, ShieldAlert } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
import { formatDateUtc } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface DeletionStage {
  stage: string;
  state: string;
}

interface DeletionRequestRecord {
  id: string;
  status: string;
  stages: DeletionStage[];
  blocked_reason?: string | null;
  completed_at?: string | null;
  created_at: string;
}

interface DeletionStatusResponse {
  legal_hold_active: boolean;
  legal_hold_reason?: string | null;
  requests: DeletionRequestRecord[];
}

export default function DeletionProgressPage() {
  const { user, isProvided } = useAuthUser();
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceSlug, setWorkspaceSlug] = useState("");
  const [statusData, setStatusData] = useState<DeletionStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const loadDeletionStatus = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const me =
        isProvided && user
          ? user
          : await apiJson<{ workspace_id: string; workspace_slug: string }>("/api/v1/auth/me");
      setWorkspaceId(me.workspace_id);
      setWorkspaceSlug(me.workspace_slug);
      const res = await apiJson<DeletionStatusResponse>(
        `/api/v1/workspaces/${me.workspace_id}/deletion-request`
      );
      setStatusData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load workspace deletion status.");
    } finally {
      setLoading(false);
    }
  }, [isProvided, user]);

  useEffect(() => {
    void loadDeletionStatus();
  }, [loadDeletionStatus]);

  async function handleRequestDeletion(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId || confirmSlug.trim() !== workspaceSlug) return;
    setSubmitting(true);
    setErr("");
    try {
      const res = await apiJson<{ receipt_sha256?: string }>(
        `/api/v1/workspaces/${workspaceId}/deletion-request`,
        { method: "POST" }
      );
      if (res.receipt_sha256) setLastReceipt(res.receipt_sha256);
      setConfirmOpen(false);
      setConfirmSlug("");
      await loadDeletionStatus();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Deletion request failed.");
      await loadDeletionStatus();
    } finally {
      setSubmitting(false);
    }
  }

  const latest = statusData?.requests[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard/settings" className="text-xs text-ink-secondary hover:text-ink-primary">
            ← Workspace Settings
          </Link>
          <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
            Deletion Progress &amp; Tombstone Receipt
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Workspace purge ledger, active legal-hold enforcement, and immutable SHA-256 tombstone receipts.
          </p>
        </div>
        <Button
          size="sm"
          variant="destructive"
          disabled={!workspaceId || Boolean(statusData?.legal_hold_active)}
          onClick={() => setConfirmOpen(true)}
        >
          Request workspace deletion
        </Button>
      </div>

      {err && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{err}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadDeletionStatus()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {statusData?.legal_hold_active && (
        <div
          role="status"
          className="rounded-control bg-status-medium-bg border border-status-medium-border px-4 py-3 text-xs text-status-medium-fg flex items-start gap-2.5"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Legal hold active:</strong>{" "}
            {statusData.legal_hold_reason || "Automated evidence purge is paused until compliance hold is released."}
          </div>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={3} />
      ) : latest ? (
        <>
          <div className="rounded-inner bg-sheet border border-subtle divide-y divide-subtle">
            {(latest.stages || []).map((stage, idx) => (
              <div key={`${stage.stage}-${idx}`} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  {stage.state === "completed" ? (
                    <CheckCircle2 className="w-4 h-4 text-status-verified-fg shrink-0" aria-hidden="true" />
                  ) : (
                    <Clock className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-semibold text-sm text-ink-primary capitalize">
                    {stage.stage.replace(/_/g, " ")}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-ink-secondary capitalize">
                  {stage.state.replace(/_/g, " ")}
                </span>
              </div>
            ))}
          </div>

          <section className="rounded-inner bg-code border border-subtle p-5 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-ink-primary font-semibold">
              <FileArchive className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Deletion Request Record</span>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-ink-secondary font-mono pt-1">
              <div>
                <dt className="text-ink-muted">Request ID</dt>
                <dd>{latest.id}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Status</dt>
                <dd>{latest.status}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Created (UTC)</dt>
                <dd>{formatDateUtc(latest.created_at)}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Tombstone SHA-256</dt>
                <dd className="break-all">{lastReceipt || "Generated on completion"}</dd>
              </div>
            </dl>
          </section>
        </>
      ) : (
        <div className="rounded-inner bg-sheet border border-subtle p-6 text-sm text-ink-secondary">
          No deletion requests have been filed for this workspace. Existing evidence artifacts, scan logs, and secrets remain active.
        </div>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setConfirmSlug("");
        }}
        title="Confirm workspace deletion"
        description="Owner-only irreversible purge of workspace secrets, targets, and scan artifacts (blocked if a legal hold is active)."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="delete-workspace-form"
              variant="destructive"
              loading={submitting}
              disabled={confirmSlug.trim() !== workspaceSlug}
            >
              Confirm purge
            </Button>
          </>
        }
      >
        <form id="delete-workspace-form" onSubmit={handleRequestDeletion} className="space-y-3">
          <Input
            label={`Type "${workspaceSlug}" to confirm`}
            value={confirmSlug}
            onChange={(e) => setConfirmSlug(e.target.value)}
            placeholder={workspaceSlug}
            className="font-mono"
            required
          />
        </form>
      </Modal>
    </div>
  );
}
