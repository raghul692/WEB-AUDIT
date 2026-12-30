"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FlaskConical, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SettingCard } from "../components/setting-card";
import { StickySaveBar } from "../components/sticky-save-bar";
import { ToggleRow } from "../components/toggle-row";
import type { CreatedApiKeyResult } from "../settings-api";
import {
  AI_MODELS,
  AI_TONES,
  applicationAiConfigSchema,
  type ApplicationAiConfig,
} from "../types";
import { ApplicationApiKeysCard } from "./application-api-keys-card";

export interface ApplicationTabProps {
  readonly application: ApplicationAiConfig;
  readonly saving: boolean;
  readonly highlightedAnchorId?: string | null;
  readonly onDirtyChange: (dirty: boolean) => void;
  readonly onSaveApplication: (draft: ApplicationAiConfig) => Promise<boolean>;
  readonly onCreateApiKey: (input: {
    name: string;
    scopes: string[];
    expiresDays: number;
  }) => Promise<CreatedApiKeyResult | null>;
  readonly onRevokeApiKey: (keyId: string) => Promise<void>;
  readonly onToggleWebhook: (webhookId: string, enabled: boolean) => Promise<void>;
  readonly onNotify: (tone: "success" | "error" | "info", message: string) => void;
}

export function ApplicationTab({
  application,
  saving,
  highlightedAnchorId,
  onDirtyChange,
  onSaveApplication,
  onCreateApiKey,
  onRevokeApiKey,
  onToggleWebhook,
  onNotify,
}: ApplicationTabProps) {
  const [draft, setDraft] = useState<ApplicationAiConfig>(application);

  useEffect(() => {
    setDraft(application);
  }, [application]);

  const isDirty = useMemo(() => {
    return (
      draft.defaultDataRegion !== application.defaultDataRegion ||
      draft.requireWorkspaceMfa !== application.requireWorkspaceMfa ||
      draft.enforceSso !== application.enforceSso ||
      draft.betaLabsEnabled !== application.betaLabsEnabled ||
      draft.autoEvidenceRedaction !== application.autoEvidenceRedaction ||
      draft.aiModel !== application.aiModel ||
      draft.aiResponseTone !== application.aiResponseTone ||
      draft.aiTemperature !== application.aiTemperature ||
      draft.aiRemediationSuggestions !== application.aiRemediationSuggestions
    );
  }, [draft, application]);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const validationOk = applicationAiConfigSchema.safeParse(draft).success;

  async function handleSave() {
    if (!validationOk) return;
    await onSaveApplication(draft);
  }

  function handleDiscard() {
    setDraft(application);
    onDirtyChange(false);
  }

  return (
    <div className="space-y-5">
      {/* 1. Workspace Policies & Beta Labs */}
      <SettingCard
        id="setting-app-workspace"
        title="Workspace Policies & Beta Labs"
        description="Control execution region, authentication policies, evidence redaction, and preview feature flags."
        highlighted={highlightedAnchorId === "setting-app-workspace"}
        headerAction={
          <Link
            href="/dashboard/settings/deletion"
            className="text-[12.5px] font-medium text-accent hover:underline inline-flex items-center gap-1"
          >
            Deletion &amp; Legal Holds
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        }
      >
        <div className="space-y-1.5 max-w-sm">
          <label htmlFor="app-data-region" className="block text-[13px] font-medium text-ink-secondary">
            Scan execution region
          </label>
          <select
            id="app-data-region"
            value={draft.defaultDataRegion}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                defaultDataRegion: e.target.value as ApplicationAiConfig["defaultDataRegion"],
              }))
            }
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary"
          >
            <option value="ap-south-1">ap-south-1 (Mumbai)</option>
            <option value="us-east-1">us-east-1 (Virginia)</option>
            <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
          </select>
          <p className="text-[12px] text-ink-muted">
            Determines regional worker pool and frozen PDF report storage residency.
          </p>
        </div>

        <div className="divide-y divide-subtle pt-2 border-t border-subtle">
          <ToggleRow
            label="Require two-factor authentication for workspace"
            description="Mandate TOTP authenticator enrollment for all workspace operators."
            checked={draft.requireWorkspaceMfa}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, requireWorkspaceMfa: checked }))
            }
          />
          <ToggleRow
            label="Enforce workspace SSO"
            description="Prefer OAuth/SSO sign-in flows for non-owner team members."
            checked={draft.enforceSso}
            onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, enforceSso: checked }))}
          />
          <ToggleRow
            label="Automatic evidence secret redaction"
            description="Mask bearer tokens, cookies, and API credentials before persisting artifacts."
            checked={draft.autoEvidenceRedaction}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, autoEvidenceRedaction: checked }))
            }
          />
          <ToggleRow
            label="Beta Labs features"
            description="Enable experimental multi-agent attack surface heuristics and trace correlation."
            checked={draft.betaLabsEnabled}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, betaLabsEnabled: checked }))
            }
            badge={
              <Badge tone="cobalt">
                <FlaskConical className="w-3 h-3" aria-hidden="true" />
                Labs
              </Badge>
            }
          />
        </div>
      </SettingCard>

      {/* 2. AI Advisory & Model Behavior */}
      <SettingCard
        id="setting-app-ai"
        title="AI Advisory & Model Defaults"
        description="Configure default model routing, response tone, and deterministic temperature bounds."
        highlighted={highlightedAnchorId === "setting-app-ai"}
        headerAction={
          <Badge tone="neutral">
            <Sparkles className="w-3 h-3 text-accent" aria-hidden="true" />
            Sanitized Context Only
          </Badge>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="ai-model-select" className="block text-[13px] font-medium text-ink-secondary">
              Default advisory model
            </label>
            <select
              id="ai-model-select"
              value={draft.aiModel}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  aiModel: e.target.value as ApplicationAiConfig["aiModel"],
                }))
              }
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary font-mono"
            >
              {AI_MODELS.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ai-tone-select" className="block text-[13px] font-medium text-ink-secondary">
              Remediation explanation tone
            </label>
            <select
              id="ai-tone-select"
              value={draft.aiResponseTone}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  aiResponseTone: e.target.value as ApplicationAiConfig["aiResponseTone"],
                }))
              }
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary capitalize"
            >
              {AI_TONES.map((tone) => (
                <option key={tone} value={tone}>
                  {tone}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="block space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-medium text-ink-secondary">Sampling temperature</span>
            <span className="font-mono text-accent">{draft.aiTemperature.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            value={draft.aiTemperature}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, aiTemperature: Number(e.target.value) }))
            }
            className="w-full accent-action"
          />
          <p className="text-[12px] text-ink-muted">
            Lower values (0.0–0.3) keep patch diffs and CVSS summaries deterministic.
          </p>
        </label>

        <div className="pt-2 border-t border-subtle">
          <ToggleRow
            label="Inline AI remediation suggestions"
            description="Generate framework-specific patch guidance inside verified findings."
            checked={draft.aiRemediationSuggestions}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, aiRemediationSuggestions: checked }))
            }
          />
        </div>
      </SettingCard>

      {/* 3. API Keys & Webhooks (Optimistic actions) */}
      <ApplicationApiKeysCard
        apiKeys={application.apiKeys}
        webhooks={application.webhooks}
        highlighted={highlightedAnchorId === "setting-app-keys"}
        onCreateKey={onCreateApiKey}
        onRevokeKey={onRevokeApiKey}
        onToggleWebhook={onToggleWebhook}
        onNotify={onNotify}
      />

      <StickySaveBar
        dirty={isDirty}
        saving={saving}
        validationErrorCount={validationOk ? 0 : 1}
        onSave={() => void handleSave()}
        onDiscard={handleDiscard}
      />
    </div>
  );
}
