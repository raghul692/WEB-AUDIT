"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateUtc } from "@/lib/api-utils";
import { copyTextSafe } from "@/lib/clipboard";
import { SettingCard } from "../components/setting-card";
import { ToggleRow } from "../components/toggle-row";
import type { CreatedApiKeyResult } from "../settings-api";
import type { ApiKeySummary, WebhookToggle } from "../types";

const AVAILABLE_SCOPES = ["read", "scan", "write", "reports"] as const;

export interface ApplicationApiKeysCardProps {
  readonly apiKeys: readonly ApiKeySummary[];
  readonly webhooks: readonly WebhookToggle[];
  readonly highlighted?: boolean;
  readonly onCreateKey: (input: {
    name: string;
    scopes: string[];
    expiresDays: number;
  }) => Promise<CreatedApiKeyResult | null>;
  readonly onRevokeKey: (keyId: string) => Promise<void>;
  readonly onToggleWebhook: (webhookId: string, enabled: boolean) => Promise<void>;
  readonly onNotify: (tone: "success" | "error" | "info", message: string) => void;
}

export function ApplicationApiKeysCard({
  apiKeys,
  webhooks,
  highlighted = false,
  onCreateKey,
  onRevokeKey,
  onToggleWebhook,
  onNotify,
}: ApplicationApiKeysCardProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["read", "scan"]);
  const [expiresDays, setExpiresDays] = useState(90);
  const [creating, setCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<CreatedApiKeyResult | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  function toggleScope(scope: string) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]
    );
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!keyName.trim() || selectedScopes.length === 0) return;
    setCreating(true);
    try {
      const created = await onCreateKey({
        name: keyName.trim(),
        scopes: selectedScopes,
        expiresDays,
      });
      if (created) {
        setRevealedKey(created);
        setKeyName("");
        setCreateOpen(false);
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyRevealed() {
    if (!revealedKey) return;
    const res = await copyTextSafe(revealedKey.secret);
    if (!res.ok) {
      onNotify("error", res.message);
      return;
    }
    setCopiedSecret(true);
    window.setTimeout(() => setCopiedSecret(false), 2000);
  }

  return (
    <SettingCard
      id="setting-app-keys"
      title="Personal Access Tokens & Webhooks"
      description="Issue scoped API credentials for CI/CD gates and toggle outbound event webhook endpoints."
      highlighted={highlighted}
      headerAction={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setCreateOpen((prev) => !prev)}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          {createOpen ? "Close" : "New token"}
        </Button>
      }
    >
      {revealedKey && (
        <div className="rounded-[6px] border border-status-verified-border bg-status-verified-bg/60 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-status-verified-fg">
              Token created — copy now (not shown again)
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyRevealed()}>
              {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSecret ? "Copied" : "Copy token"}
            </Button>
          </div>
          <code className="block font-mono text-[12.5px] text-ink-primary bg-code border border-subtle rounded-[4px] px-2.5 py-1.5 break-all">
            {revealedKey.secret}
          </code>
        </div>
      )}

      {createOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-[6px] border border-strong bg-code/60 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Token label"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="GitHub Actions CI Gate"
              required
            />
            <div className="space-y-1.5">
              <label htmlFor="pat-expiry" className="block text-[13px] font-medium text-ink-secondary">
                Expiration
              </label>
              <select
                id="pat-expiry"
                value={expiresDays}
                onChange={(e) => setExpiresDays(Number(e.target.value))}
                className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary"
              >
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
                <option value={180}>180 days</option>
                <option value={365}>365 days</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[12.5px] font-medium text-ink-secondary">Scopes</span>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_SCOPES.map((scope) => {
                const active = selectedScopes.includes(scope);
                return (
                  <button
                    key={scope}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleScope(scope)}
                    className={`px-2.5 py-1 rounded-[4px] border text-[12px] font-mono transition-colors ${
                      active
                        ? "border-focus bg-accent-soft text-accent"
                        : "border-subtle bg-code text-ink-muted hover:text-ink-primary"
                    }`}
                  >
                    {scope}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={creating}
              disabled={!keyName.trim() || selectedScopes.length === 0}
            >
              Generate token
            </Button>
          </div>
        </form>
      )}

      {/* Existing API Keys */}
      <div className="space-y-2">
        <div className="section-label">Active Tokens ({apiKeys.length})</div>
        {apiKeys.length === 0 ? (
          <p className="text-[13px] text-ink-muted py-1">
            No workspace personal access tokens issued yet.
          </p>
        ) : (
          <ul className="divide-y divide-subtle">
            {apiKeys.map((key) => (
              <li key={key.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                    <span className="text-[13.5px] font-medium text-ink-primary">{key.name}</span>
                    <code className="text-[11.5px] font-mono text-ink-muted bg-code px-1.5 py-0.5 rounded-[4px] border border-subtle">
                      {key.prefix}
                    </code>
                  </div>
                  <div className="text-[11.5px] text-ink-muted flex flex-wrap items-center gap-2">
                    <span>Scopes: {key.scopes.join(", ")}</span>
                    {key.expiresAt && <span>· Expires {formatDateUtc(key.expiresAt)}</span>}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void onRevokeKey(key.id)}
                  aria-label={`Revoke ${key.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5 text-status-critical-fg" aria-hidden="true" />
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Outbound Webhooks */}
      <div className="pt-3 border-t border-subtle space-y-2">
        <div className="section-label">Outbound Webhooks ({webhooks.length})</div>
        {webhooks.length === 0 ? (
          <p className="text-[13px] text-ink-muted py-1">
            No webhook endpoints registered for this workspace.
          </p>
        ) : (
          <div className="divide-y divide-subtle">
            {webhooks.map((hook) => (
              <ToggleRow
                key={hook.id}
                label={hook.name}
                description={`Events: ${hook.events.join(", ")}`}
                checked={hook.enabled}
                onCheckedChange={(next) => void onToggleWebhook(hook.id, next)}
                badge={
                  hook.lastStatus !== null ? (
                    <Badge tone={hook.lastStatus < 400 ? "verified" : "amber"}>
                      HTTP {hook.lastStatus}
                    </Badge>
                  ) : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
    </SettingCard>
  );
}
