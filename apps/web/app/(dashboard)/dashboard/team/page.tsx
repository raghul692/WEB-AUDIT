"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, Copy, RefreshCw, UserPlus, Users } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
import { normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface MemberItem {
  id: string;
  user_id: string;
  email?: string;
  role: string;
  invitation_state: string;
}

export default function DashboardTeamPage() {
  const { user, isProvided } = useAuthUser();
  const [workspaceId, setWorkspaceId] = useState("");
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("analyst");
  const [inviteToken, setInviteToken] = useState("");
  const [copiedToken, setCopiedToken] = useState<"idle" | "copied" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTeam = useCallback(async () => {
    setError("");
    try {
      const resolvedWorkspaceId =
        isProvided && user?.workspace_id
          ? user.workspace_id
          : (await apiJson<{ workspace_id: string }>("/api/v1/auth/me")).workspace_id;
      setWorkspaceId(resolvedWorkspaceId);
      const mems = await apiJson<unknown>(`/api/v1/workspaces/${resolvedWorkspaceId}/members`);
      setMembers(normalizeList<MemberItem>(mems));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team");
    } finally {
      setLoading(false);
    }
  }, [isProvided, user?.workspace_id]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  async function handleRoleChange(userId: string, role: string) {
    if (!workspaceId) return;
    setError("");
    try {
      await apiJson(`/api/v1/workspaces/${workspaceId}/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Role update failed");
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceId) return;
    setError("");
    setCopiedToken("idle");
    try {
      const res = await apiJson<{ invite_token?: string | null; invite_token_preview?: string | null }>(
        `/api/v1/workspaces/${workspaceId}/invitations`,
        {
          method: "POST",
          body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
        }
      );
      setInviteToken(res.invite_token || "");
      if (!res.invite_token && res.invite_token_preview) {
        setError(`Invitation email queued (token preview: ${res.invite_token_preview}). Plaintext tokens are withheld in production.`);
      }
      setInviteEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invitation failed");
    }
  }

  async function handleCopyInviteToken() {
    if (!inviteToken) return;
    const res = await copyTextSafe(inviteToken);
    setCopiedToken(res.ok ? "copied" : "error");
    if (!res.ok) setError(res.message);
    setTimeout(() => setCopiedToken("idle"), 2000);
  }

  const ownerCount = members.filter((m) => m.role === "owner").length;

  async function handleRemoveMember(m: MemberItem) {
    if (!workspaceId) return;
    if (m.role === "owner" && ownerCount <= 1) {
      setError("Last-owner guard: transfer ownership to another member before removing the sole Owner.");
      return;
    }
    setBusyUserId(m.user_id);
    setError("");
    setStatusMsg("");
    try {
      await apiJson(`/api/v1/workspaces/${workspaceId}/members/${m.user_id}`, {
        method: "DELETE",
      });
      setStatusMsg(`Removed ${m.email || m.user_id} from workspace.`);
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleTransferOwnership(m: MemberItem) {
    if (!workspaceId) return;
    setBusyUserId(m.user_id);
    setError("");
    setStatusMsg("");
    try {
      await apiJson(`/api/v1/workspaces/${workspaceId}/transfer-ownership`, {
        method: "POST",
        body: JSON.stringify({ new_owner_user_id: m.user_id }),
      });
      setStatusMsg(`Transferred workspace ownership to ${m.email || m.user_id}.`);
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ownership transfer failed");
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Team &amp; RBAC Access
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Enforce server-side Owner, Admin, Analyst, Developer, and Viewer permissions per workspace.
          </p>
        </div>
        <Link
          href="/dashboard/settings"
          className="min-h-11 sm:min-h-8 inline-flex items-center text-sm text-accent hover:underline"
        >
          ← Workspace Settings
        </Link>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={loadTeam}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {inviteToken && (
        <div
          role="status"
          className="rounded-lg bg-sheet border border-status-verified-border px-4 py-3.5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-status-verified-fg">
              Shown once — store securely (72h expiry)
            </div>
            <Button variant="outline" size="sm" onClick={handleCopyInviteToken}>
              {copiedToken === "copied" ? (
                <Check className="w-3.5 h-3.5 text-status-verified-fg" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedToken === "copied" ? "Copied" : copiedToken === "error" ? "Copy failed" : "Copy token"}</span>
            </Button>
          </div>
          <code className="block font-mono text-xs text-ink-primary break-all select-all bg-code border border-subtle rounded-md px-3 py-2">
            {inviteToken}
          </code>
        </div>
      )}

      <form
        onSubmit={handleInvite}
        className="rounded-lg bg-sheet border border-subtle p-5 space-y-3.5"
      >
        <div className="flex items-center gap-2 text-sm font-medium text-ink-primary">
          <UserPlus className="w-4 h-4 text-accent" aria-hidden="true" />
          <span>Invite workspace member</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6">
            <Input
              label="Work email"
              type="email"
              required
              placeholder="colleague@yourcompany.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
          </div>
          <div className="sm:col-span-3 space-y-1.5">
            <label htmlFor="invite-role" className="block text-sm font-medium text-ink-secondary">
              Role
            </label>
            <select
              id="invite-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong text-[16px] md:text-sm text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            >
              <option value="admin">Admin</option>
              <option value="analyst">Analyst</option>
              <option value="developer">Developer</option>
              <option value="viewer">Viewer</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <Button type="submit" className="w-full">
              Generate invite
            </Button>
          </div>
        </div>
      </form>

      {statusMsg && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {statusMsg}
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="rounded-lg border border-subtle bg-sheet overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-left">
            <thead>
              <tr className="border-b border-subtle text-xs text-ink-muted">
                <th className="py-2.5 px-4 font-medium">Member</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">RBAC Role</th>
                <th className="py-2.5 px-4 font-medium text-right">Governance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5 text-ink-primary">
                      <Users className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                      <span className="text-sm">{m.email || m.user_id}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-status-verified-fg capitalize">
                    {m.invitation_state}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <select
                      aria-label={`Role for ${m.email || m.user_id}`}
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.user_id, e.target.value)}
                      className="h-9 min-h-11 sm:min-h-8 px-2.5 rounded-md bg-code border border-strong text-[16px] md:text-xs font-medium text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                    >
                      <option value="owner">Owner</option>
                      <option value="admin">Admin</option>
                      <option value="analyst">Analyst</option>
                      <option value="developer">Developer</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      {m.role !== "owner" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={busyUserId === m.user_id}
                          onClick={() => void handleTransferOwnership(m)}
                        >
                          Transfer ownership
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={busyUserId === m.user_id}
                        onClick={() => void handleRemoveMember(m)}
                      >
                        Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
