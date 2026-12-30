import { z } from "zod";

export const SETTINGS_SECTION_IDS = [
  "account",
  "appearance",
  "application",
  "notifications",
  "privacy",
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

export const THEME_MODES = ["dark", "light", "system"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const FONT_SCALES = ["sm", "md", "lg"] as const;
export type FontScale = (typeof FONT_SCALES)[number];

export const FOCUS_INDICATOR_STYLES = ["standard", "enhanced"] as const;
export type FocusIndicatorStyle = (typeof FOCUS_INDICATOR_STYLES)[number];

export const LANDING_ROUTES = [
  "/dashboard",
  "/dashboard/findings",
  "/dashboard/scans",
  "/dashboard/projects",
  "/dashboard/reports",
] as const;

export const AI_MODELS = [
  "gemini-2.5-pro",
  "gemini-2.5-flash",
  "claude-sonnet-4",
  "gpt-4.1",
] as const;
export type AiModelId = (typeof AI_MODELS)[number];

export const AI_TONES = ["concise", "technical", "executive"] as const;
export type AiTone = (typeof AI_TONES)[number];

export interface ShortcutBinding {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly category: "Navigation" | "Settings" | "Workflow";
  readonly keys: string;
  readonly defaultKeys: string;
}

export const DEFAULT_SHORTCUTS: readonly ShortcutBinding[] = [
  {
    id: "command_palette",
    label: "Quick Command / Search",
    description: "Open global command palette or filter settings",
    category: "Settings",
    keys: "Mod+K",
    defaultKeys: "Mod+K",
  },
  {
    id: "save_settings",
    label: "Save Active Section",
    description: "Persist pending changes in the active settings view",
    category: "Settings",
    keys: "Mod+S",
    defaultKeys: "Mod+S",
  },
  {
    id: "nav_overview",
    label: "Go to Overview",
    description: "Jump to workspace telemetry overview",
    category: "Navigation",
    keys: "G then O",
    defaultKeys: "G then O",
  },
  {
    id: "nav_findings",
    label: "Go to Findings",
    description: "Open findings triage explorer",
    category: "Navigation",
    keys: "G then F",
    defaultKeys: "G then F",
  },
  {
    id: "new_scan",
    label: "Launch New Audit",
    description: "Open scan setup wizard",
    category: "Workflow",
    keys: "C",
    defaultKeys: "C",
  },
];

export const sessionInfoSchema = z.object({
  id: z.string(),
  deviceLabel: z.string(),
  browser: z.string(),
  os: z.string(),
  ipAddress: z.string(),
  location: z.string(),
  lastActiveAt: z.string(),
  createdAt: z.string(),
  isCurrent: z.boolean(),
});

export type SessionInfo = z.infer<typeof sessionInfoSchema>;

export const accountProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(80, "Display name must be 80 characters or fewer"),
  email: z.string().trim().email("Enter a valid work email address"),
  pendingEmail: z.string().email().nullable().optional(),
  emailVerified: z.boolean(),
  avatarDataUrl: z.string().max(1_500_000, "Avatar image is too large").nullable(),
  timezone: z.string().min(1).max(64),
  landingRoute: z.enum(LANDING_ROUTES),
  mfaEnabled: z.boolean(),
  role: z.string(),
  workspaceId: z.string(),
  workspaceName: z.string(),
  workspaceSlug: z.string(),
});

export type AccountProfile = z.infer<typeof accountProfileSchema>;

export const emailChangeSchema = z.object({
  newEmail: z.string().trim().email("Enter a valid new email address"),
  currentPassword: z.string().min(1, "Enter your current password to verify email change"),
});

export type EmailChangeInput = z.infer<typeof emailChangeSchema>;

export const accessibilityConfigSchema = z.object({
  theme: z.enum(THEME_MODES),
  fontScale: z.enum(FONT_SCALES),
  highContrast: z.boolean(),
  reducedMotion: z.boolean(),
  focusIndicator: z.enum(FOCUS_INDICATOR_STYLES),
  shortcutBindings: z.record(z.string(), z.string().min(1).max(24)),
});

export type AccessibilityConfig = z.infer<typeof accessibilityConfigSchema>;

export const apiKeySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(z.string()),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
});

export type ApiKeySummary = z.infer<typeof apiKeySummarySchema>;

export const webhookToggleSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  enabled: z.boolean(),
  events: z.array(z.string()),
  lastStatus: z.number().nullable(),
});

export type WebhookToggle = z.infer<typeof webhookToggleSchema>;

export const applicationAiConfigSchema = z.object({
  defaultDataRegion: z.enum(["ap-south-1", "us-east-1", "eu-central-1"]),
  requireWorkspaceMfa: z.boolean(),
  enforceSso: z.boolean(),
  betaLabsEnabled: z.boolean(),
  autoEvidenceRedaction: z.boolean(),
  aiModel: z.enum(AI_MODELS),
  aiResponseTone: z.enum(AI_TONES),
  aiTemperature: z.number().min(0).max(1),
  aiRemediationSuggestions: z.boolean(),
  apiKeys: z.array(apiKeySummarySchema),
  webhooks: z.array(webhookToggleSchema),
});

export type ApplicationAiConfig = z.infer<typeof applicationAiConfigSchema>;

export const notificationChannelMatrixRowSchema = z.object({
  email: z.boolean(),
  inApp: z.boolean(),
  push: z.boolean(),
});

export type NotificationChannelState = z.infer<typeof notificationChannelMatrixRowSchema>;

export const notificationMatrixSchema = z.object({
  securityAlerts: notificationChannelMatrixRowSchema,
  productUpdates: notificationChannelMatrixRowSchema,
  workspaceActivity: notificationChannelMatrixRowSchema,
  scanDigestCadence: z.enum(["realtime", "daily", "weekly", "off"]),
  pauseAll: z.object({
    enabled: z.boolean(),
    untilIso: z.string().nullable(),
    quietHoursEnabled: z.boolean(),
    quietStart: z.string().regex(/^\d{2}:\d{2}$/),
    quietEnd: z.string().regex(/^\d{2}:\d{2}$/),
  }),
});

export type NotificationMatrix = z.infer<typeof notificationMatrixSchema>;

export const auditActivityEntrySchema = z.object({
  id: z.string(),
  action: z.string(),
  resourceType: z.string(),
  actorEmail: z.string(),
  ipAddress: z.string().nullable(),
  createdAt: z.string(),
});

export type AuditActivityEntry = z.infer<typeof auditActivityEntrySchema>;

export const privacyAuditConfigSchema = z.object({
  telemetryOptIn: z.boolean(),
  crashReportsOptIn: z.boolean(),
  sessionCookieConsent: z.boolean(),
  retentionDays: z.union([z.literal(30), z.literal(90), z.literal(365)]),
  recentActivity: z.array(auditActivityEntrySchema),
});

export type PrivacyAuditConfig = z.infer<typeof privacyAuditConfigSchema>;

export interface UserSettings {
  readonly userId: string;
  readonly account: AccountProfile;
  readonly sessions: SessionInfo[];
  readonly appearance: AccessibilityConfig;
  readonly application: ApplicationAiConfig;
  readonly notifications: NotificationMatrix;
  readonly privacy: PrivacyAuditConfig;
  readonly updatedAt: string;
}

export interface SettingsSearchEntry {
  readonly id: string;
  readonly section: SettingsSectionId;
  readonly title: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly anchorId: string;
}

export const SETTINGS_SEARCH_INDEX: readonly SettingsSearchEntry[] = [
  {
    id: "account-profile",
    section: "account",
    title: "Profile & Avatar",
    description: "Avatar crop preview, display name, timezone, and default route",
    keywords: ["avatar", "photo", "crop", "name", "timezone", "profile"],
    anchorId: "setting-account-profile",
  },
  {
    id: "account-email",
    section: "account",
    title: "Email & Verification",
    description: "Change primary sign-in email and check verification status",
    keywords: ["email", "verify", "verification", "resend"],
    anchorId: "setting-account-email",
  },
  {
    id: "account-mfa",
    section: "account",
    title: "Two-Factor Authentication (2FA)",
    description: "Configure TOTP authenticator app and single-use recovery codes",
    keywords: ["2fa", "mfa", "totp", "authenticator", "recovery", "security"],
    anchorId: "setting-account-mfa",
  },
  {
    id: "account-sessions",
    section: "account",
    title: "Active Sessions",
    description: "Inspect signed-in devices, IP addresses, and revoke access",
    keywords: ["sessions", "devices", "ip", "location", "revoke", "logout"],
    anchorId: "setting-account-sessions",
  },
  {
    id: "account-danger",
    section: "account",
    title: "Danger Zone",
    description: "Temporarily deactivate account or permanently delete data",
    keywords: ["delete", "deactivate", "danger", "purge", "remove account"],
    anchorId: "setting-account-danger",
  },
  {
    id: "appearance-theme",
    section: "appearance",
    title: "Theme & Surface Mode",
    description: "Switch between Precision Dark, Daylight Light, or System sync",
    keywords: ["theme", "dark", "light", "system", "appearance"],
    anchorId: "setting-appearance-theme",
  },
  {
    id: "appearance-a11y",
    section: "appearance",
    title: "Typography & Contrast",
    description: "Font scaling, high-contrast mode, reduced motion, and ARIA focus rings",
    keywords: ["font", "scale", "contrast", "motion", "reduced", "focus", "aria", "a11y"],
    anchorId: "setting-appearance-a11y",
  },
  {
    id: "appearance-shortcuts",
    section: "appearance",
    title: "Keyboard Shortcuts",
    description: "Inspect and customize global and settings keyboard shortcuts",
    keywords: ["keyboard", "shortcuts", "hotkeys", "cmd+k", "keybindings"],
    anchorId: "setting-appearance-shortcuts",
  },
  {
    id: "app-workspace",
    section: "application",
    title: "Workspace & Feature Labs",
    description: "Execution region, SSO/MFA policies, and Beta labs flags",
    keywords: ["workspace", "beta", "labs", "feature flags", "region", "sso"],
    anchorId: "setting-app-workspace",
  },
  {
    id: "app-ai",
    section: "application",
    title: "AI Advisory Configuration",
    description: "Default AI model, remediation tone, and temperature controls",
    keywords: ["ai", "model", "gemini", "claude", "temperature", "advisory"],
    anchorId: "setting-app-ai",
  },
  {
    id: "app-keys",
    section: "application",
    title: "Personal Access Tokens & Webhooks",
    description: "Create scoped API keys and toggle outbound webhook endpoints",
    keywords: ["api", "keys", "tokens", "pat", "webhooks", "integrations"],
    anchorId: "setting-app-keys",
  },
  {
    id: "notif-matrix",
    section: "notifications",
    title: "Notification Delivery Matrix",
    description: "Email, In-App, and Push routing per event category",
    keywords: ["notifications", "email", "push", "in-app", "alerts", "matrix"],
    anchorId: "setting-notif-matrix",
  },
  {
    id: "notif-pause",
    section: "notifications",
    title: "Pause & Quiet Hours",
    description: "Pause all notifications temporarily or schedule quiet hours",
    keywords: ["pause", "dnd", "quiet hours", "mute", "schedule"],
    anchorId: "setting-notif-pause",
  },
  {
    id: "privacy-export",
    section: "privacy",
    title: "Data Export & Local Cache",
    description: "Download JSON/CSV personal archive and clear browser draft cache",
    keywords: ["export", "json", "csv", "gdpr", "cache", "localstorage"],
    anchorId: "setting-privacy-export",
  },
  {
    id: "privacy-audit",
    section: "privacy",
    title: "Telemetry & Activity Audit Log",
    description: "Cookie consent, telemetry preferences, and recent security events",
    keywords: ["telemetry", "cookies", "privacy", "audit", "activity", "log"],
    anchorId: "setting-privacy-audit",
  },
];

export const DEFAULT_APPEARANCE_CONFIG: AccessibilityConfig = {
  theme: "dark",
  fontScale: "md",
  highContrast: false,
  reducedMotion: false,
  focusIndicator: "standard",
  shortcutBindings: Object.fromEntries(
    DEFAULT_SHORTCUTS.map((item) => [item.id, item.defaultKeys])
  ),
};
