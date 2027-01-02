"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthUser } from "@/components/auth-user-context";
import {
  applyAppearanceToDocument,
  persistAndApplyAppearance,
  readLocalAppearance,
  subscribeSystemTheme,
} from "./appearance-engine";
import {
  createWorkspaceApiKey,
  extractRateLimitSeconds,
  fetchRecentAuditActivity,
  fetchUserSettings,
  patchAccountProfile,
  revokeAllOtherSessions,
  revokeUserSession,
  revokeWorkspaceApiKey,
  saveApplicationAndWorkspaceSettings,
  saveNotificationMatrix,
  savePrivacyPreferences,
  syncAppearanceToServer,
  toggleWorkspaceWebhook,
  type CreatedApiKeyResult,
} from "./settings-api";
import type {
  AccessibilityConfig,
  AccountProfile,
  ApplicationAiConfig,
  NotificationMatrix,
  PrivacyAuditConfig,
  SettingsSectionId,
  UserSettings,
} from "./types";

export interface SettingsToast {
  readonly id: number;
  readonly tone: "success" | "error" | "info";
  readonly message: string;
}

export interface UseSettingsStoreResult {
  readonly settings: UserSettings | null;
  readonly loading: boolean;
  readonly loadError: string;
  readonly savingSection: SettingsSectionId | null;
  readonly dirtySections: ReadonlySet<SettingsSectionId>;
  readonly rateLimitRemaining: number;
  readonly toast: SettingsToast | null;
  readonly reload: () => Promise<void>;
  readonly dismissToast: () => void;
  readonly showToast: (tone: SettingsToast["tone"], message: string) => void;
  readonly markDirty: (section: SettingsSectionId, dirty: boolean) => void;
  readonly updateAppearance: (next: AccessibilityConfig) => Promise<void>;
  readonly saveAccountProfile: (draft: AccountProfile) => Promise<boolean>;
  readonly revokeSessionOptimistic: (sessionId: string) => Promise<void>;
  readonly revokeOtherSessionsOptimistic: () => Promise<void>;
  readonly patchMfaStatus: (enabled: boolean) => void;
  readonly patchPendingEmail: (pendingEmail: string | null) => void;
  readonly saveApplicationConfig: (draft: ApplicationAiConfig) => Promise<boolean>;
  readonly createApiKeyAction: (input: {
    name: string;
    scopes: string[];
    expiresDays: number;
  }) => Promise<CreatedApiKeyResult | null>;
  readonly revokeApiKeyOptimistic: (keyId: string) => Promise<void>;
  readonly toggleWebhookOptimistic: (webhookId: string, enabled: boolean) => Promise<void>;
  readonly updateNotificationsOptimistic: (next: NotificationMatrix) => Promise<void>;
  readonly updatePrivacyOptimistic: (next: PrivacyAuditConfig) => Promise<void>;
  readonly refreshAuditLog: () => Promise<void>;
}

export function useSettingsStore(): UseSettingsStoreResult {
  const { user: authUser, isProvided, refreshUser, setUserData } = useAuthUser();
  const authUserRef = useRef(authUser);
  authUserRef.current = authUser;
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingSection, setSavingSection] = useState<SettingsSectionId | null>(null);
  const [dirtySections, setDirtySections] = useState<Set<SettingsSectionId>>(() => new Set());
  const [rateLimitRemaining, setRateLimitRemaining] = useState(0);
  const [toast, setToast] = useState<SettingsToast | null>(null);

  const showToast = useCallback((tone: SettingsToast["tone"], message: string) => {
    setToast({ id: Date.now(), tone, message });
  }, []);

  const dismissToast = useCallback(() => {
    setToast(null);
  }, []);

  const reload = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setLoadError("");
    try {
      const localAppearance = readLocalAppearance();
      applyAppearanceToDocument(localAppearance);
      let prefetchedMe = isProvided ? authUserRef.current : null;
      if (isProvided && (forceRefresh || !prefetchedMe)) {
        prefetchedMe = await refreshUser();
      }
      const data = await fetchUserSettings(prefetchedMe);
      setSettings(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Unable to load settings.");
    } finally {
      setLoading(false);
    }
  }, [isProvided, refreshUser]);

  useEffect(() => {
    void reload(false);
  }, [reload]);

  useEffect(() => {
    const mode = settings?.appearance.theme ?? readLocalAppearance().theme;
    return subscribeSystemTheme(mode, () => {
      // Document attributes are updated directly inside subscribeSystemTheme
    });
  }, [settings?.appearance.theme]);

  useEffect(() => {
    if (rateLimitRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitRemaining((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitRemaining]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (dirtySections.size === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirtySections]);

  const markDirty = useCallback((section: SettingsSectionId, dirty: boolean) => {
    setDirtySections((prev) => {
      const has = prev.has(section);
      if (has === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(section);
      else next.delete(section);
      return next;
    });
  }, []);

  const handleApiFailure = useCallback(
    (err: unknown, fallbackMessage: string) => {
      const retrySec = extractRateLimitSeconds(err);
      if (retrySec !== null) {
        setRateLimitRemaining(retrySec);
        showToast("error", `Rate limit reached. Retry in ${retrySec}s.`);
        return;
      }
      showToast("error", err instanceof Error ? err.message : fallbackMessage);
    },
    [showToast]
  );

  const updateAppearance = useCallback(
    async (next: AccessibilityConfig) => {
      const snapshot = settings;
      persistAndApplyAppearance(next);
      setSettings((prev) => (prev ? { ...prev, appearance: next } : prev));

      try {
        await syncAppearanceToServer(next);
        showToast("success", "Appearance & accessibility preferences applied.");
      } catch (err) {
        // Revert only if server rejects preference schema; keep local CSS intact on offline 401
        if (snapshot && err instanceof Error && !err.message.includes("session expired")) {
          persistAndApplyAppearance(snapshot.appearance);
          setSettings(snapshot);
          handleApiFailure(err, "Failed to sync appearance preferences.");
          return;
        }
        showToast("info", "Applied locally. Sign in sync pending.");
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const saveAccountProfile = useCallback(
    async (draft: AccountProfile): Promise<boolean> => {
      if (!settings) return false;
      const snapshot = settings;
      setSavingSection("account");
      setSettings({ ...settings, account: draft });

      try {
        const updatedMe = await patchAccountProfile(draft);
        if (isProvided) {
          setUserData(updatedMe);
        }
        markDirty("account", false);
        showToast("success", "Account profile saved.");
        return true;
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Failed to update account profile.");
        return false;
      } finally {
        setSavingSection(null);
      }
    },
    [settings, isProvided, setUserData, markDirty, showToast, handleApiFailure]
  );

  const revokeSessionOptimistic = useCallback(
    async (sessionId: string) => {
      if (!settings) return;
      const snapshot = settings;
      setSettings({
        ...settings,
        sessions: settings.sessions.filter((s) => s.id !== sessionId),
      });
      try {
        await revokeUserSession(sessionId);
        showToast("success", "Session revoked and refresh token invalidated.");
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Could not revoke session.");
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const revokeOtherSessionsOptimistic = useCallback(async () => {
    if (!settings) return;
    const snapshot = settings;
    setSettings({
      ...settings,
      sessions: settings.sessions.filter((s) => s.isCurrent),
    });
    try {
      await revokeAllOtherSessions();
      showToast("success", "All other active sessions revoked.");
    } catch (err) {
      setSettings(snapshot);
      handleApiFailure(err, "Could not revoke other sessions.");
    }
  }, [settings, showToast, handleApiFailure]);

  const patchMfaStatus = useCallback((enabled: boolean) => {
    setSettings((prev) =>
      prev ? { ...prev, account: { ...prev.account, mfaEnabled: enabled } } : prev
    );
  }, []);

  const patchPendingEmail = useCallback((pendingEmail: string | null) => {
    setSettings((prev) =>
      prev ? { ...prev, account: { ...prev.account, pendingEmail } } : prev
    );
  }, []);

  const saveApplicationConfig = useCallback(
    async (draft: ApplicationAiConfig): Promise<boolean> => {
      if (!settings) return false;
      const snapshot = settings;
      setSavingSection("application");
      setSettings({ ...settings, application: draft });

      try {
        await saveApplicationAndWorkspaceSettings(settings.account.workspaceId, draft);
        markDirty("application", false);
        showToast("success", "Application & AI defaults saved.");
        return true;
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Failed to save application settings.");
        return false;
      } finally {
        setSavingSection(null);
      }
    },
    [settings, markDirty, showToast, handleApiFailure]
  );

  const createApiKeyAction = useCallback(
    async (input: {
      name: string;
      scopes: string[];
      expiresDays: number;
    }): Promise<CreatedApiKeyResult | null> => {
      if (!settings) return null;
      try {
        const created = await createWorkspaceApiKey(settings.account.workspaceId, input);
        setSettings((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            application: {
              ...prev.application,
              apiKeys: [
                {
                  id: created.id,
                  name: created.name,
                  prefix: created.key_prefix,
                  scopes: created.scopes,
                  lastUsedAt: null,
                  expiresAt: created.expires_at,
                  createdAt: new Date().toISOString(),
                },
                ...prev.application.apiKeys,
              ],
            },
          };
        });
        showToast("success", "Personal access token created. Copy it now—shown once only.");
        return created;
      } catch (err) {
        handleApiFailure(err, "Failed to create API key.");
        return null;
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const revokeApiKeyOptimistic = useCallback(
    async (keyId: string) => {
      if (!settings) return;
      const snapshot = settings;
      setSettings({
        ...settings,
        application: {
          ...settings.application,
          apiKeys: settings.application.apiKeys.filter((k) => k.id !== keyId),
        },
      });
      try {
        await revokeWorkspaceApiKey(settings.account.workspaceId, keyId);
        showToast("success", "API key revoked.");
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Failed to revoke API key.");
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const toggleWebhookOptimistic = useCallback(
    async (webhookId: string, enabled: boolean) => {
      if (!settings) return;
      const snapshot = settings;
      setSettings({
        ...settings,
        application: {
          ...settings.application,
          webhooks: settings.application.webhooks.map((w) =>
            w.id === webhookId ? { ...w, enabled } : w
          ),
        },
      });
      try {
        await toggleWorkspaceWebhook(webhookId, enabled);
        showToast("success", enabled ? "Webhook endpoint enabled." : "Webhook endpoint paused.");
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Failed to update webhook state.");
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const updateNotificationsOptimistic = useCallback(
    async (next: NotificationMatrix) => {
      if (!settings) return;
      const snapshot = settings;
      setSettings({ ...settings, notifications: next });
      try {
        await saveNotificationMatrix(next);
        showToast("success", "Notification preferences updated.");
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Failed to update notification preferences.");
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const updatePrivacyOptimistic = useCallback(
    async (next: PrivacyAuditConfig) => {
      if (!settings) return;
      const snapshot = settings;
      setSettings({ ...settings, privacy: next });
      try {
        await savePrivacyPreferences(next);
        showToast("success", "Privacy & telemetry preferences updated.");
      } catch (err) {
        setSettings(snapshot);
        handleApiFailure(err, "Failed to update privacy preferences.");
      }
    },
    [settings, showToast, handleApiFailure]
  );

  const refreshAuditLog = useCallback(async () => {
    try {
      const entries = await fetchRecentAuditActivity();
      setSettings((prev) =>
        prev ? { ...prev, privacy: { ...prev.privacy, recentActivity: entries } } : prev
      );
      showToast("info", "Activity audit log refreshed.");
    } catch (err) {
      handleApiFailure(err, "Failed to refresh audit log.");
    }
  }, [showToast, handleApiFailure]);

  return {
    settings,
    loading,
    loadError,
    savingSection,
    dirtySections,
    rateLimitRemaining,
    toast,
    reload: () => reload(true),
    dismissToast,
    showToast,
    markDirty,
    updateAppearance,
    saveAccountProfile,
    revokeSessionOptimistic,
    revokeOtherSessionsOptimistic,
    patchMfaStatus,
    patchPendingEmail,
    saveApplicationConfig,
    createApiKeyAction,
    revokeApiKeyOptimistic,
    toggleWebhookOptimistic,
    updateNotificationsOptimistic,
    updatePrivacyOptimistic,
    refreshAuditLog,
  };
}
