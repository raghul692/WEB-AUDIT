"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, Copy, KeyRound, Plus, RefreshCw, Trash2 } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
import { formatDateUtc, normalizeList } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface ApiKeyItem {
  id: string;
  name: string;
  key_prefix?: string;
  prefix?: string;
  scopes: string[];
  created_at: string;
  expires_at?: string;
  revoked_at?: string | null;
}

interface CreateKeyResponse {
  id?: string;
  name?: string;
  key_prefix?: string;
  secret?: string;
  api_key?: string;
  key?: string;
  expires_at?: string;
}

export default function DeveloperApiKeysPage() {
  const { user, isProvided } = useAuthUser();
  const [workspaceId, setWorkspaceId] = useState("");
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [webhooksCount, setWebhooksCount] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStep, setModalStep] = useState<"create" | "reveal">("create");
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["read", "scan"]);
  const [expiryDays, setExpiryDays] = useState("90");
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState("");
  const [copied, setCopied] = useState<"idle" | "copied" | "error">("idle");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");

  const loadAll = useCallback(async () => {
    setErr("");
    try {
      const resolvedWorkspaceId =
        isProvided && user?.workspace_id
          ? user.workspace_id
          : (await apiJson<{ workspace_id: string }>("/api/v1/auth/me")).workspace_id;
      setWorkspaceId(resolvedWorkspaceId);
      const [kRes, whRes] = await Promise.all([
        apiJson<unknown>(`/api/v1/workspaces/${resolvedWorkspaceId}/api-keys`),
        apiJson<unknown>("/api/v1/webhooks"),
      ]);
      setKeys(normalizeList<ApiKeyItem>(kRes));
      setWebhooksCount(normalizeList<unknown>(whRes).length);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load API keys");
    } finally {
      setLoading(false);
    }
  }, [isProvided, user?.workspace_id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function openCreateModal() {
    setModalStep("create");
    setRevealedSecret("");
    setCopied("idle");
    setKeyName("");
    setSelectedScopes(["read", "scan"]);
    setExpiryDays("90");
    setErr("");
    setModalOpen(true);
  }

  function acknowledgeAndCloseReveal() {
    setRevealedSecret("");
    setCopied("idle");
    setModalStep("create");
    setModalOpen(false);
  }

  async function copySecret() {
    if (!revealedSecret) return;
    const res = await copyTextSafe(revealedSecret);
    setCopied(res.ok ? "copied" : "error");
    if (!res.ok) setErr(res.message);
    setTimeout(() => setCopied("idle"), 2000);
  }

  function toggleScope(scope: string) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    const label = keyName.trim();
    if (!workspaceId || !label) return;
    setCreating(true);
    setErr("");
    try {
      // DEF-S2-05 resolved: API key parameters sent in POST JSON body.
      const res = await apiJson<CreateKeyResponse>(
        `/api/v1/workspaces/${workspaceId}/api-keys`,
        {
          method: "POST",
          body: JSON.stringify({
            name: label,
            scopes: selectedScopes.length > 0 ? selectedScopes : ["read", "scan"],
            expires_days: Number(expiryDays) || 90,
          }),
        }
      );
      const secret = res.secret || res.api_key || res.key || "";
      const prefixOnly = res.key_prefix || (secret ? secret.slice(0, 10) : "wa_key");

      const effectiveScopes = selectedScopes.length > 0 ? selectedScopes : ["read", "scan"];
      // Commit Step 1 result immediately by prepending prefix-only record before Step 2 secret reveal
      setKeys((prev) => [
        {
          id: res.id || `key_${Date.now()}`,
          name: res.name || label,
          key_prefix: prefixOnly,
          scopes: effectiveScopes,
          created_at: new Date().toISOString(),
          expires_at: res.expires_at,
        },
        ...prev,
      ]);

      setRevealedSecret(secret);
      setKeyName("");
      setModalStep("reveal");
      loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create API key");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevokeKey(keyId: string) {
    if (!workspaceId) return;
    setRevokingId(keyId);
    setErr("");
    try {
      await apiJson(`/api/v1/workspaces/${workspaceId}/api-keys/${keyId}`, {
        method: "DELETE",
      });
      const nowIso = new Date().toISOString();
      setKeys((prev) => prev.map((k) => (k.id === keyId ? { ...k, revoked_at: nowIso } : k)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to revoke API key");
    } finally {
      setRevokingId(null);
    }
  }

  const isRevealStep = modalStep === "reveal";

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Developer &amp; API keys
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Scoped automation credentials and HMAC-SHA256 signed webhook endpoints.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/api-playground"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            API Playground →
          </Link>
          <Link
            href="/dashboard/webhooks"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center tabular-nums transition-colors duration-quick"
          >
            Webhooks ({webhooksCount})
          </Link>
          <Button onClick={openCreateModal}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create API key</span>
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
          <Button variant="outline" size="sm" onClick={loadAll}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="rounded-outer panel-machined border border-subtle overflow-x-auto">
          <table className="w-full sm:min-w-max border-collapse text-left">
            <thead>
              <tr className="bg-rail border-b border-subtle text-xs font-medium text-ink-muted">
                <th className="py-2.5 px-3 sm:px-4">Key name &amp; prefix</th>
                <th className="hidden sm:table-cell py-2.5 px-4">Scopes</th>
                <th className="hidden sm:table-cell py-2.5 px-4 text-right">Created (UTC)</th>
                <th className="py-2.5 px-3 sm:px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle text-sm">
              {keys.map((k) => {
                const displayPrefix = k.key_prefix ?? k.prefix ?? "wa_key";
                const isRevoked = Boolean(k.revoked_at);
                return (
                  <tr key={k.id} className="hover:bg-elevated transition-colors duration-quick">
                    <td className="py-3 px-3 sm:px-4">
                      <div className="font-medium text-ink-primary flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
                        <span className={isRevoked ? "line-through text-ink-muted" : ""}>{k.name}</span>
                      </div>
                      <div className="font-mono text-xs text-ink-muted mt-0.5">
                        {displayPrefix}… {isRevoked ? "(Revoked)" : ""}
                      </div>
                      <div className="sm:hidden text-[11px] text-ink-secondary mt-1 tabular-nums">
                        {(k.scopes || []).join(", ") || "N/A"} · {formatDateUtc(k.created_at)}
                      </div>
                    </td>
                    <td className="hidden sm:table-cell py-3 px-4 text-xs text-ink-secondary">
                      {(k.scopes || []).join(", ") || "N/A"}
                    </td>
                    <td className="hidden sm:table-cell py-3 px-4 text-xs text-ink-muted text-right tabular-nums">
                      {formatDateUtc(k.created_at)}
                    </td>
                    <td className="py-3 px-3 sm:px-4 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isRevoked}
                        loading={revokingId === k.id}
                        onClick={() => void handleRevokeKey(k.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isRevoked ? "Revoked" : "Revoke"}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {keys.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-sm text-ink-muted">
                    No workspace API keys provisioned yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!isRevealStep) setModalOpen(false);
        }}
        disableEscape={isRevealStep}
        disableBackdropClose={isRevealStep}
        hideCloseButton={isRevealStep}
        title={isRevealStep ? "Store your new API key" : "Create scoped API key"}
        description={
          isRevealStep
            ? "This plaintext secret is shown once only. Escape and backdrop dismissal are locked until you confirm."
            : "Generates a hashed bearer credential scoped to the active workspace."
        }
        footer={
          isRevealStep ? (
            <>
              <Button variant="outline" onClick={copySecret}>
                {copied === "copied" ? (
                  <Check className="w-4 h-4 text-status-verified-fg" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{copied === "copied" ? "Copied" : copied === "error" ? "Copy failed" : "Copy secret"}</span>
              </Button>
              <Button onClick={acknowledgeAndCloseReveal}>I have saved this secret</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="create-api-key-form" loading={creating}>
                Create key
              </Button>
            </>
          )
        }
      >
        {isRevealStep ? (
          <div className="space-y-3">
            <div className="rounded-md bg-code border border-status-verified-border p-3.5 space-y-1.5">
              <div className="section-label text-status-verified-fg">Plaintext Bearer Credential</div>
              <code className="block font-mono text-xs text-ink-primary break-all select-all">
                {revealedSecret || "(Server did not return a secret payload)"}
              </code>
            </div>
            <p className="text-xs text-ink-secondary">
              The key prefix has already been committed to the workspace table above. Store this secret in your CI vault now.
            </p>
          </div>
        ) : (
          <form id="create-api-key-form" onSubmit={handleCreateKey} className="space-y-3.5">
            <Input
              label="Key label"
              required
              placeholder="CI Deploy Gate (GitHub Actions)"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
            />
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-ink-secondary">Scopes</span>
              <div className="flex flex-wrap gap-3 text-xs">
                {["read", "scan", "write", "reports"].map((scope) => (
                  <label key={scope} className="flex items-center gap-2 min-h-[32px] cursor-pointer text-ink-primary capitalize">
                    <input
                      type="checkbox"
                      checked={selectedScopes.includes(scope)}
                      onChange={() => toggleScope(scope)}
                    />
                    <span>{scope}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="api-key-expiry" className="block text-xs font-medium text-ink-secondary">
                Expiry window
              </label>
              <select
                id="api-key-expiry"
                value={expiryDays}
                onChange={(e) => setExpiryDays(e.target.value)}
                className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control bg-code border border-strong text-[16px] md:text-xs text-ink-primary"
              >
                <option value="30">30 days</option>
                <option value="90">90 days (recommended)</option>
                <option value="365">1 year</option>
              </select>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
