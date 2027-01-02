"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, Mail, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingCard } from "../components/setting-card";
import { StickySaveBar } from "../components/sticky-save-bar";
import {
  deactivateUserAccount,
  deleteUserAccount,
  requestEmailChange,
  resendVerificationEmail,
} from "../settings-api";
import {
  LANDING_ROUTES,
  accountProfileSchema,
  emailChangeSchema,
  type AccountProfile,
  type SessionInfo,
} from "../types";
import { AccountMfaCard } from "./account-mfa-card";
import { AccountSessionsCard } from "./account-sessions-card";

const AccountAvatarCropper = dynamic(
  () => import("./account-avatar-cropper").then((mod) => mod.AccountAvatarCropper),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-wrap items-center gap-4" aria-hidden="true">
        <Skeleton className="h-16 w-16 rounded-full shrink-0" />
        <div className="space-y-2 flex-1 min-w-0">
          <Skeleton className="h-8 w-36 rounded-[6px]" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      </div>
    ),
  }
);

const DangerZoneModal = dynamic(
  () => import("../components/danger-zone-modal").then((mod) => mod.DangerZoneModal),
  { ssr: false }
);

export interface AccountTabProps {
  readonly account: AccountProfile;
  readonly sessions: readonly SessionInfo[];
  readonly saving: boolean;
  readonly rateLimitRemaining: number;
  readonly highlightedAnchorId?: string | null;
  readonly onDirtyChange: (dirty: boolean) => void;
  readonly onSaveProfile: (draft: AccountProfile) => Promise<boolean>;
  readonly onRevokeSession: (sessionId: string) => Promise<void>;
  readonly onRevokeOtherSessions: () => Promise<void>;
  readonly onMfaStatusChange: (enabled: boolean) => void;
  readonly onPendingEmailChange: (pendingEmail: string | null) => void;
  readonly onNotify: (tone: "success" | "error" | "info", message: string) => void;
}

type FieldErrorMap = Partial<Record<"displayName" | "timezone" | "landingRoute", string>>;

function validateProfileDraft(draft: AccountProfile): FieldErrorMap {
  const result = accountProfileSchema.safeParse(draft);
  if (result.success) return {};
  const map: FieldErrorMap = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0];
    if (key === "displayName" || key === "timezone" || key === "landingRoute") {
      map[key] = issue.message;
    }
  }
  return map;
}

export function AccountTab({
  account,
  sessions,
  saving,
  rateLimitRemaining,
  highlightedAnchorId,
  onDirtyChange,
  onSaveProfile,
  onRevokeSession,
  onRevokeOtherSessions,
  onMfaStatusChange,
  onPendingEmailChange,
  onNotify,
}: AccountTabProps) {
  const [draft, setDraft] = useState<AccountProfile>(account);
  const [showErrors, setShowErrors] = useState(false);

  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);

  const [dangerMode, setDangerMode] = useState<"deactivate" | "delete" | null>(null);
  const [dangerBusy, setDangerBusy] = useState(false);
  const [dangerError, setDangerError] = useState("");

  useEffect(() => {
    setDraft(account);
  }, [account]);

  const isDirty = useMemo(() => {
    return (
      draft.displayName !== account.displayName ||
      draft.timezone !== account.timezone ||
      draft.landingRoute !== account.landingRoute ||
      draft.avatarDataUrl !== account.avatarDataUrl
    );
  }, [draft, account]);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const fieldErrors = useMemo(() => validateProfileDraft(draft), [draft]);
  const errorCount = Object.keys(fieldErrors).length;

  async function handleProfileSave() {
    setShowErrors(true);
    if (errorCount > 0) return;
    await onSaveProfile(draft);
  }

  function handleProfileDiscard() {
    setDraft(account);
    setShowErrors(false);
    onDirtyChange(false);
  }

  async function handleEmailChangeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEmailError("");
    const parsed = emailChangeSchema.safeParse({ newEmail, currentPassword });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? "Check email change inputs.");
      return;
    }

    setEmailBusy(true);
    try {
      const res = await requestEmailChange(parsed.data);
      onPendingEmailChange(res.pendingEmail || parsed.data.newEmail);
      setEmailChangeOpen(false);
      setNewEmail("");
      setCurrentPassword("");
      onNotify("success", `Verification link dispatched to ${parsed.data.newEmail}.`);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : "Failed to initiate email change.");
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleResendVerification() {
    setResendBusy(true);
    try {
      await resendVerificationEmail();
      onNotify("success", "Verification link sent to your email address.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Unable to resend verification email.");
    } finally {
      setResendBusy(false);
    }
  }

  async function handleDangerConfirm(payload: { confirmation: string; mfaCode?: string }) {
    if (!dangerMode) return;
    setDangerBusy(true);
    setDangerError("");
    try {
      if (dangerMode === "deactivate") {
        await deactivateUserAccount("user_initiated_settings");
        onNotify("info", "Account deactivated. Active sessions revoked.");
      } else {
        await deleteUserAccount(payload.confirmation, payload.mfaCode);
        onNotify("info", "Account deletion scheduled and tokens invalidated.");
      }
      setDangerMode(null);
    } catch (err) {
      setDangerError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setDangerBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. Profile & Avatar */}
      <SettingCard
        id="setting-account-profile"
        title="Profile & Avatar"
        description="Manage how your operator identity appears across audit logs, findings assignments, and PDF dossiers."
        highlighted={highlightedAnchorId === "setting-account-profile"}
      >
        <AccountAvatarCropper
          currentAvatarUrl={draft.avatarDataUrl}
          displayName={draft.displayName}
          onApplyAvatar={(dataUrl) => setDraft((prev) => ({ ...prev, avatarDataUrl: dataUrl }))}
        />

        <div className="border-t border-subtle pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Display name"
            value={draft.displayName}
            onChange={(e) => setDraft((prev) => ({ ...prev, displayName: e.target.value }))}
            error={showErrors ? fieldErrors.displayName : undefined}
            hint="Visible to workspace members and in compliance exports."
          />

          <div className="space-y-1.5">
            <label htmlFor="settings-timezone" className="block text-[13px] font-medium text-ink-secondary">
              Display timezone
            </label>
            <select
              id="settings-timezone"
              value={draft.timezone}
              onChange={(e) => setDraft((prev) => ({ ...prev, timezone: e.target.value }))}
              className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[16px] md:text-[13.5px] text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST · UTC+05:30)</option>
              <option value="UTC">UTC (Coordinated Universal Time)</option>
              <option value="America/New_York">America/New_York (EST/EDT)</option>
              <option value="Europe/London">Europe/London (GMT/BST)</option>
            </select>
            <p className="text-[12px] text-ink-muted">Used for scan schedules and audit timestamps.</p>
          </div>
        </div>

        <div className="space-y-1.5 max-w-sm">
          <label htmlFor="settings-landing-route" className="block text-[13px] font-medium text-ink-secondary">
            Default landing route
          </label>
          <select
            id="settings-landing-route"
            value={draft.landingRoute}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                landingRoute: e.target.value as AccountProfile["landingRoute"],
              }))
            }
            className="w-full h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-[6px] bg-code border border-strong text-[13.5px] text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
          >
            {LANDING_ROUTES.map((route) => (
              <option key={route} value={route}>
                {route}
              </option>
            ))}
          </select>
          <p className="text-[12px] text-ink-muted">Destination immediately after sign-in.</p>
        </div>
      </SettingCard>

      {/* 2. Email & Verification */}
      <SettingCard
        id="setting-account-email"
        title="Email & Verification"
        description="Primary work email used for authentication, MFA recovery alerts, and security digests."
        highlighted={highlightedAnchorId === "setting-account-email"}
        headerAction={
          <Badge tone={account.emailVerified ? "verified" : "amber"}>
            {account.emailVerified ? (
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {account.emailVerified ? "Verified" : "Pending Verification"}
          </Badge>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-mono text-ink-primary">{account.email}</div>
            {account.pendingEmail && (
              <p className="text-[12px] text-status-medium-fg">
                Pending verification for <span className="font-mono">{account.pendingEmail}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(!account.emailVerified || account.pendingEmail) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={resendBusy}
                disabled={rateLimitRemaining > 0}
                onClick={() => void handleResendVerification()}
              >
                Resend verification
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setEmailChangeOpen((prev) => !prev)}
            >
              {emailChangeOpen ? "Close" : "Change email"}
            </Button>
          </div>
        </div>

        {emailChangeOpen && (
          <form
            onSubmit={handleEmailChangeSubmit}
            className="mt-3 pt-4 border-t border-subtle space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="New email address"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="operator@company.com"
                required
              />
              <Input
                label="Current password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Verify password"
                required
              />
            </div>
            {emailError && (
              <p role="alert" className="text-[12px] text-status-critical-fg">
                {emailError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEmailChangeOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={emailBusy} disabled={rateLimitRemaining > 0}>
                Send verification link
              </Button>
            </div>
          </form>
        )}
      </SettingCard>

      {/* 3. Two-Factor Authentication */}
      <AccountMfaCard
        mfaEnabled={account.mfaEnabled}
        highlighted={highlightedAnchorId === "setting-account-mfa"}
        onMfaStatusChange={onMfaStatusChange}
        onNotify={onNotify}
      />

      {/* 4. Active Sessions */}
      <AccountSessionsCard
        sessions={sessions}
        highlighted={highlightedAnchorId === "setting-account-sessions"}
        onRevokeSession={onRevokeSession}
        onRevokeOtherSessions={onRevokeOtherSessions}
      />

      {/* 5. Danger Zone (Destructive red strictly isolated here) */}
      <SettingCard
        id="setting-account-danger"
        tone="danger"
        title="Danger Zone"
        description="Irreversible account lifecycle actions. Active sessions and API tokens are revoked immediately."
        highlighted={highlightedAnchorId === "setting-account-danger"}
        headerAction={
          <ShieldAlert className="w-4 h-4 text-status-critical-fg" aria-hidden="true" />
        }
      >
        <div className="divide-y divide-status-critical-border/40">
          <div className="pb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-ink-primary">Deactivate account</div>
              <p className="text-[12.5px] text-ink-muted">
                Temporarily suspend sign-in access while preserving workspace audit artifacts.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rateLimitRemaining > 0}
              onClick={() => {
                setDangerError("");
                setDangerMode("deactivate");
              }}
            >
              Deactivate
            </Button>
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-status-critical-fg">
                Delete account permanently
              </div>
              <p className="text-[12.5px] text-ink-muted">
                Erase personal profile, sessions, and owned credentials subject to legal-hold checks.
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={rateLimitRemaining > 0}
              onClick={() => {
                setDangerError("");
                setDangerMode("delete");
              }}
            >
              Delete account
            </Button>
          </div>
        </div>
      </SettingCard>

      <StickySaveBar
        dirty={isDirty}
        saving={saving}
        validationErrorCount={showErrors ? errorCount : 0}
        onSave={() => void handleProfileSave()}
        onDiscard={handleProfileDiscard}
      />

      <DangerZoneModal
        open={dangerMode !== null}
        onClose={() => setDangerMode(null)}
        title={dangerMode === "deactivate" ? "Deactivate account" : "Permanently delete account"}
        description={
          dangerMode === "deactivate"
            ? "Your profile will be locked and all refresh tokens immediately revoked."
            : "This action cannot be undone once purge workers complete."
        }
        warningPoints={
          dangerMode === "deactivate"
            ? [
                "All active browser sessions will be signed out immediately.",
                "Scheduled workspace scans owned by other members continue running.",
              ]
            : [
                "All personal access tokens, MFA factors, and sessions are destroyed.",
                "Personal data and preferences are purged outside immutable legal-hold logs.",
              ]
        }
        confirmationToken={dangerMode === "deactivate" ? "DEACTIVATE" : "DELETE MY ACCOUNT"}
        actionLabel={dangerMode === "deactivate" ? "Confirm Deactivation" : "Permanently Delete"}
        requireMfaCode={account.mfaEnabled && dangerMode === "delete"}
        loading={dangerBusy}
        error={dangerError}
        onConfirm={handleDangerConfirm}
      />
    </div>
  );
}
