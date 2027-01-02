import { ApiError, apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { readLocalAppearance } from "./appearance-engine";
import {
  DEFAULT_APPEARANCE_CONFIG,
  LANDING_ROUTES,
  type AccessibilityConfig,
  type AccountProfile,
  type ApiKeySummary,
  type ApplicationAiConfig,
  type AuditActivityEntry,
  type EmailChangeInput,
  type NotificationMatrix,
  type PrivacyAuditConfig,
  type SessionInfo,
  type UserSettings,
  type WebhookToggle,
} from "./types";

export interface BackendMeResponse {
  id: string;
  email: string;
  display_name?: string | null;
  role: string;
  workspace_id: string;
  workspace_name: string;
  workspace_slug: string;
  workspace_data_region?: string;
  workspace_require_mfa?: boolean;
  workspace_enforce_sso?: boolean;
  email_verified?: boolean;
  mfa_enabled?: boolean;
  preferences?: Record<string, unknown>;
}

interface RawSessionRecord {
  id: string;
  device_label?: string;
  browser?: string;
  os?: string;
  ip_address?: string;
  location?: string;
  last_active_at?: string;
  created_at?: string;
  is_current?: boolean;
}

interface RawApiKeyRecord {
  id: string;
  name: string;
  key_prefix?: string;
  prefix?: string;
  scopes?: string[];
  last_used_at?: string | null;
  expires_at?: string | null;
  created_at: string;
}

interface RawWebhookRecord {
  id: string;
  name?: string;
  url: string;
  enabled?: boolean;
  is_active?: boolean;
  events?: string[];
  last_status?: number | null;
}

interface RawAuditLogRecord {
  id: string;
  action: string;
  resource_type?: string;
  actor_email?: string;
  ip_address?: string | null;
  created_at: string;
}

export interface MfaEnrollmentStart {
  secret: string;
  otpauth_uri: string;
  verified: boolean;
}

export interface MfaVerificationResult {
  mfa_enabled: boolean;
  recovery_codes: string[];
}

function asLandingRoute(raw: unknown): AccountProfile["landingRoute"] {
  if (typeof raw === "string" && (LANDING_ROUTES as readonly string[]).includes(raw)) {
    return raw as AccountProfile["landingRoute"];
  }
  return "/dashboard";
}

function asDataRegion(raw: unknown): ApplicationAiConfig["defaultDataRegion"] {
  if (raw === "ap-south-1" || raw === "us-east-1" || raw === "eu-central-1") {
    return raw;
  }
  return "ap-south-1";
}

function mapSessions(rawSessions: RawSessionRecord[]): SessionInfo[] {
  if (rawSessions.length === 0) {
    return [
      {
        id: "current-browser-session",
        deviceLabel: "Current session active",
        browser: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 36) : "Web Browser",
        os: "Active Workstation",
        ipAddress: "Multi-session listing unavailable",
        location: "HttpOnly cookie session",
        lastActiveAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        isCurrent: true,
      },
    ];
  }
  return rawSessions.map((item) => ({
    id: item.id,
    deviceLabel: item.device_label || "Web Session",
    browser: item.browser || "Browser",
    os: item.os || "Unknown OS",
    ipAddress: item.ip_address || "Hidden",
    location: item.location || "Unresolved",
    lastActiveAt: item.last_active_at || item.created_at || new Date().toISOString(),
    createdAt: item.created_at || new Date().toISOString(),
    isCurrent: Boolean(item.is_current),
  }));
}

function mapApiKeys(rawKeys: RawApiKeyRecord[]): ApiKeySummary[] {
  return rawKeys.map((key) => ({
    id: key.id,
    name: key.name,
    prefix: key.key_prefix || key.prefix || "wa_live_••••",
    scopes: Array.isArray(key.scopes) ? key.scopes : ["read"],
    lastUsedAt: key.last_used_at ?? null,
    expiresAt: key.expires_at ?? null,
    createdAt: key.created_at,
  }));
}

function mapWebhooks(rawHooks: RawWebhookRecord[]): WebhookToggle[] {
  return rawHooks.map((hook) => ({
    id: hook.id,
    name: hook.name || hook.url,
    url: hook.url,
    enabled: hook.enabled ?? hook.is_active ?? true,
    events: Array.isArray(hook.events) ? hook.events : ["scan.completed"],
    lastStatus: hook.last_status ?? null,
  }));
}

function mapAuditLogs(rawLogs: RawAuditLogRecord[], fallbackEmail: string): AuditActivityEntry[] {
  return rawLogs.map((entry) => ({
    id: entry.id,
    action: entry.action,
    resourceType: entry.resource_type || "account",
    actorEmail: entry.actor_email || fallbackEmail,
    ipAddress: entry.ip_address ?? null,
    createdAt: entry.created_at,
  }));
}

function buildAppearanceFromPrefs(prefs: Record<string, unknown>): AccessibilityConfig {
  const local = readLocalAppearance();
  const serverAppearance =
    typeof prefs.appearance === "object" && prefs.appearance !== null
      ? (prefs.appearance as Partial<AccessibilityConfig>)
      : {};

  return {
    ...DEFAULT_APPEARANCE_CONFIG,
    ...serverAppearance,
    ...local,
    shortcutBindings: {
      ...DEFAULT_APPEARANCE_CONFIG.shortcutBindings,
      ...(serverAppearance.shortcutBindings ?? {}),
      ...(local.shortcutBindings ?? {}),
    },
  };
}

function buildNotificationsFromPrefs(prefs: Record<string, unknown>): NotificationMatrix {
  const criticalAlerts = typeof prefs.critical_alerts === "boolean" ? prefs.critical_alerts : true;
  const scanDigest = typeof prefs.scan_digest === "boolean" ? prefs.scan_digest : true;
  const serverMatrix =
    typeof prefs.notifications === "object" && prefs.notifications !== null
      ? (prefs.notifications as Partial<NotificationMatrix>)
      : {};

  return {
    securityAlerts: serverMatrix.securityAlerts ?? {
      email: criticalAlerts,
      inApp: true,
      push: false,
    },
    productUpdates: serverMatrix.productUpdates ?? {
      email: false,
      inApp: true,
      push: false,
    },
    workspaceActivity: serverMatrix.workspaceActivity ?? {
      email: scanDigest,
      inApp: true,
      push: false,
    },
    scanDigestCadence: serverMatrix.scanDigestCadence ?? (scanDigest ? "daily" : "off"),
    pauseAll: serverMatrix.pauseAll ?? {
      enabled: false,
      untilIso: null,
      quietHoursEnabled: false,
      quietStart: "22:00",
      quietEnd: "07:00",
    },
  };
}

function buildPrivacyFromPrefs(
  prefs: Record<string, unknown>,
  recentActivity: AuditActivityEntry[]
): PrivacyAuditConfig {
  const rawPrivacy =
    typeof prefs.privacy === "object" && prefs.privacy !== null
      ? (prefs.privacy as Partial<PrivacyAuditConfig>)
      : {};

  return {
    telemetryOptIn: rawPrivacy.telemetryOptIn ?? false,
    crashReportsOptIn: rawPrivacy.crashReportsOptIn ?? false,
    sessionCookieConsent: rawPrivacy.sessionCookieConsent ?? true,
    retentionDays: rawPrivacy.retentionDays ?? 90,
    recentActivity,
  };
}

function buildApplicationConfig(
  me: BackendMeResponse,
  prefs: Record<string, unknown>,
  apiKeys: ApiKeySummary[],
  webhooks: WebhookToggle[]
): ApplicationAiConfig {
  const rawApp =
    typeof prefs.application === "object" && prefs.application !== null
      ? (prefs.application as Partial<ApplicationAiConfig>)
      : {};

  return {
    defaultDataRegion: asDataRegion(me.workspace_data_region),
    requireWorkspaceMfa: Boolean(me.workspace_require_mfa),
    enforceSso: Boolean(me.workspace_enforce_sso),
    betaLabsEnabled: Boolean(rawApp.betaLabsEnabled),
    autoEvidenceRedaction: rawApp.autoEvidenceRedaction ?? true,
    aiModel: rawApp.aiModel ?? "gemini-2.5-pro",
    aiResponseTone: rawApp.aiResponseTone ?? "technical",
    aiTemperature: typeof rawApp.aiTemperature === "number" ? rawApp.aiTemperature : 0.2,
    aiRemediationSuggestions: rawApp.aiRemediationSuggestions ?? true,
    apiKeys,
    webhooks,
  };
}

async function fetchOptionalList<T>(path: string): Promise<T[]> {
  try {
    const res = await apiJson<unknown>(path);
    return normalizeList<T>(res);
  } catch {
    return [];
  }
}

export async function fetchUserSettings(
  prefetchedMe?: BackendMeResponse | null
): Promise<UserSettings> {
  const me = prefetchedMe ?? (await apiJson<BackendMeResponse>("/api/v1/auth/me"));
  const prefs = me.preferences ?? {};

  const [keysRes, webhooksRes, logsRes] = await Promise.all([
    fetchOptionalList<RawApiKeyRecord>(`/api/v1/workspaces/${me.workspace_id}/api-keys`),
    fetchOptionalList<RawWebhookRecord>("/api/v1/webhooks"),
    fetchOptionalList<RawAuditLogRecord>("/api/v1/audit-logs?limit=15"),
  ]);
  const sessionsRes: RawSessionRecord[] = [];

  const account: AccountProfile = {
    displayName: me.display_name || me.email.split("@")[0] || "Operator",
    email: me.email,
    pendingEmail: typeof prefs.pending_email === "string" ? prefs.pending_email : null,
    emailVerified: Boolean(me.email_verified),
    avatarDataUrl: typeof prefs.avatar_data_url === "string" ? prefs.avatar_data_url : null,
    timezone: typeof prefs.timezone === "string" ? prefs.timezone : "Asia/Kolkata",
    landingRoute: asLandingRoute(prefs.landing_route),
    mfaEnabled: Boolean(me.mfa_enabled),
    role: me.role,
    workspaceId: me.workspace_id,
    workspaceName: me.workspace_name,
    workspaceSlug: me.workspace_slug,
  };

  return {
    userId: me.id,
    account,
    sessions: mapSessions(sessionsRes),
    appearance: buildAppearanceFromPrefs(prefs),
    application: buildApplicationConfig(
      me,
      prefs,
      mapApiKeys(keysRes),
      mapWebhooks(webhooksRes)
    ),
    notifications: buildNotificationsFromPrefs(prefs),
    privacy: buildPrivacyFromPrefs(prefs, mapAuditLogs(logsRes, me.email)),
    updatedAt: new Date().toISOString(),
  };
}

export async function patchAccountProfile(profile: Partial<AccountProfile>): Promise<BackendMeResponse> {
  return apiJson<BackendMeResponse>("/api/v1/auth/me/preferences", {
    method: "PATCH",
    body: JSON.stringify({
      display_name: profile.displayName,
      timezone: profile.timezone,
      landing_route: profile.landingRoute,
      avatar_data_url: profile.avatarDataUrl,
    }),
  });
}

export async function requestEmailChange(input: EmailChangeInput): Promise<{ pendingEmail: string }> {
  return apiJson<{ pendingEmail: string }>("/api/v1/auth/email-change", {
    method: "POST",
    body: JSON.stringify({
      new_email: input.newEmail,
      current_password: input.currentPassword,
    }),
  });
}

export async function resendVerificationEmail(): Promise<{ sent: boolean }> {
  return apiJson<{ sent: boolean }>("/api/v1/auth/verify-email/resend", {
    method: "POST",
  });
}

export async function syncAppearanceToServer(config: AccessibilityConfig): Promise<void> {
  await apiJson("/api/v1/auth/me/preferences", {
    method: "PATCH",
    body: JSON.stringify({ appearance: config }),
  });
}

export async function revokeUserSession(sessionId: string): Promise<void> {
  await apiJson(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
}

export async function revokeAllOtherSessions(): Promise<void> {
  await apiJson("/api/v1/auth/sessions", {
    method: "DELETE",
  });
}

export async function startMfaEnrollment(): Promise<MfaEnrollmentStart> {
  return apiJson<MfaEnrollmentStart>("/api/v1/auth/mfa/enroll", {
    method: "POST",
  });
}

export async function verifyMfaEnrollment(code: string): Promise<MfaVerificationResult> {
  return apiJson<MfaVerificationResult>("/api/v1/auth/mfa/verify", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function disableMfaEnrollment(code: string): Promise<{ mfa_enabled: boolean }> {
  return apiJson<{ mfa_enabled: boolean }>("/api/v1/auth/mfa", {
    method: "DELETE",
    body: JSON.stringify({ code }),
  });
}

export async function deactivateUserAccount(reason: string): Promise<void> {
  await apiJson("/api/v1/auth/deactivate", {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function deleteUserAccount(
  confirmationText: string,
  mfaCode?: string
): Promise<void> {
  const headers: Record<string, string> = {};
  if (mfaCode) headers["X-MFA-Code"] = mfaCode;

  await apiJson("/api/v1/account", {
    method: "DELETE",
    headers,
    body: JSON.stringify({ confirmation: confirmationText }),
  });
}

export interface CreatedApiKeyResult {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  secret: string;
  expires_at: string;
}

export async function saveApplicationAndWorkspaceSettings(
  workspaceId: string,
  config: ApplicationAiConfig
): Promise<void> {
  await Promise.all([
    apiJson(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}`, {
      method: "PATCH",
      body: JSON.stringify({
        data_region: config.defaultDataRegion,
        require_mfa: config.requireWorkspaceMfa,
        enforce_sso: config.enforceSso,
      }),
    }),
    apiJson("/api/v1/auth/me/preferences", {
      method: "PATCH",
      body: JSON.stringify({
        application: {
          betaLabsEnabled: config.betaLabsEnabled,
          autoEvidenceRedaction: config.autoEvidenceRedaction,
          aiModel: config.aiModel,
          aiResponseTone: config.aiResponseTone,
          aiTemperature: config.aiTemperature,
          aiRemediationSuggestions: config.aiRemediationSuggestions,
        },
      }),
    }),
  ]);
}

export async function createWorkspaceApiKey(
  workspaceId: string,
  input: { name: string; scopes: string[]; expiresDays: number }
): Promise<CreatedApiKeyResult> {
  return apiJson<CreatedApiKeyResult>(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/api-keys`,
    {
      method: "POST",
      body: JSON.stringify({
        name: input.name,
        scopes: input.scopes,
        expires_days: input.expiresDays,
      }),
    }
  );
}

export async function revokeWorkspaceApiKey(workspaceId: string, keyId: string): Promise<void> {
  await apiJson(
    `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/api-keys/${encodeURIComponent(keyId)}`,
    { method: "DELETE" }
  );
}

export async function toggleWorkspaceWebhook(webhookId: string, enabled: boolean): Promise<void> {
  await apiJson(`/api/v1/webhooks/${encodeURIComponent(webhookId)}`, {
    method: "PATCH",
    body: JSON.stringify({ is_active: enabled }),
  });
}

export async function saveNotificationMatrix(matrix: NotificationMatrix): Promise<void> {
  await apiJson("/api/v1/auth/me/preferences", {
    method: "PATCH",
    body: JSON.stringify({
      critical_alerts: matrix.securityAlerts.email,
      scan_digest: matrix.scanDigestCadence !== "off",
      notifications: matrix,
    }),
  });
}

export async function savePrivacyPreferences(privacy: PrivacyAuditConfig): Promise<void> {
  await apiJson("/api/v1/auth/me/preferences", {
    method: "PATCH",
    body: JSON.stringify({
      privacy: {
        telemetryOptIn: privacy.telemetryOptIn,
        crashReportsOptIn: privacy.crashReportsOptIn,
        sessionCookieConsent: privacy.sessionCookieConsent,
        retentionDays: privacy.retentionDays,
      },
    }),
  });
}

export async function fetchRecentAuditActivity(): Promise<AuditActivityEntry[]> {
  const logs = await fetchOptionalList<RawAuditLogRecord>("/api/v1/audit-logs?limit=15");
  return mapAuditLogs(logs, "operator");
}

export function extractRateLimitSeconds(error: unknown): number | null {
  if (error instanceof ApiError && error.status === 429) {
    return error.retryAfterSeconds ?? 60;
  }
  return null;
}
