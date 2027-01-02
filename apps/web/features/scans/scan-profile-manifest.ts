export type ScanProfileId = "public-standard" | "passive-headers" | "deep-authorized";

export interface ScanProfileDefinition {
  readonly id: ScanProfileId;
  readonly mode: "public" | "deep";
  readonly name: string;
  readonly summary: string;
  readonly durationEstimate: string;
  readonly engineCountLabel: string;
  readonly includedEngines: readonly string[];
  readonly safetyNote: string;
}

export const SCAN_PROFILES: readonly ScanProfileDefinition[] = [
  {
    id: "public-standard",
    mode: "public",
    name: "Standard Public",
    summary:
      "Bounded crawl with offline axe-core v4.14.1, Chromium CWV, security headers, TLS/DNS, SEO & routing checks.",
    durationEstimate: "~3 min",
    engineCountLabel: "All passive engines",
    includedEngines: [
      "Security Config",
      "TLS & DNS",
      "Frontend & DOM",
      "Chromium Lab CWV",
      "axe-core v4.14.1",
      "SEO & Indexing",
      "Privacy & Consent",
      "Routing & Errors",
    ],
    safetyNote: "Non-destructive read-only inspection on public routes.",
  },
  {
    id: "passive-headers",
    mode: "public",
    name: "Passive Headers & TLS",
    summary: "Fast surface check for HSTS, CSP policy, TLS cipher suites, and cookie security flags.",
    durationEstimate: "~45 sec",
    engineCountLabel: "4 passive engines",
    includedEngines: [
      "HTTP Security Headers",
      "CSP Policy",
      "TLS & Cipher Suite",
      "Cookie Security Flags",
    ],
    safetyNote: "Single-origin passive handshake with minimal request footprint.",
  },
  {
    id: "deep-authorized",
    mode: "deep",
    name: "Deep Authorized Audit",
    summary: "Authenticated runtime, source review, API contracts & database RLS inspection.",
    durationEstimate: "~8 min",
    engineCountLabel: "Full authorized suite",
    includedEngines: [
      "Security Config",
      "Backend Runtime",
      "API Contracts",
      "Database RLS & Access",
      "Frontend & DOM",
      "Chromium Lab CWV",
      "axe-core v4.14.1",
      "Cloud & Privacy",
    ],
    safetyNote: "Requires server-side Deep Audit capability and verified domain ownership.",
  },
] as const;

export const EXCLUSION_PRESETS: readonly string[] = [
  "/admin/*",
  "/logout",
  "/api/internal/*",
  "/wp-admin/*",
  "*.pdf",
];

export const MAX_PAGES_OPTIONS = [
  { value: "10", label: "10", hint: "Spot-check" },
  { value: "25", label: "25", hint: "Default" },
  { value: "50", label: "50", hint: "Extended" },
  { value: "100", label: "100", hint: "Max cap" },
] as const;

export const RATE_LIMIT_OPTIONS = [
  { value: "15", label: "15 req/s", hint: "Conservative" },
  { value: "25", label: "25 req/s", hint: "Default" },
  { value: "50", label: "50 req/s", hint: "Burst" },
] as const;

export const PENDING_ENGINE_QUEUE_PREVIEW: readonly {
  readonly key: string;
  readonly label: string;
  readonly scope: string;
}[] = [
  { key: "security_config", label: "Security Config", scope: "Headers & CSP" },
  { key: "infra_dns_tls", label: "TLS & DNS", scope: "Ciphers & HSTS" },
  { key: "frontend_browser", label: "Frontend & DOM", scope: "Console & Forms" },
  { key: "performance_cwv", label: "Chromium Lab CWV", scope: "LCP · CLS · TTFB" },
  { key: "accessibility", label: "Offline axe-core", scope: "WCAG 2.2 AA" },
  { key: "seo_indexability", label: "SEO & Indexing", scope: "Robots & Meta" },
  { key: "api_contract", label: "API Contracts", scope: "CORS & OpenAPI" },
  { key: "privacy_consent", label: "Privacy & Consent", scope: "Trackers & Cookies" },
  { key: "reliability_routing", label: "Routing & Errors", scope: "Redirects & 4xx" },
];

const TELEMETRY_EVENT_LABELS: Readonly<Record<string, string>> = {
  "scan.queued": "Run queued for worker dispatch",
  "scan.validating": "Target validated & SSRF checks passed",
  "scan.discovering": "Crawler started on same-origin scope",
  "scan.scanning": "Engines dispatched across discovered pages",
  "scan.normalizing": "Findings normalized & posture score computed",
  "scan.reporting": "Frozen PDF dossier compiled",
  "scan.completed": "Scan run completed and sealed",
  "scan.completed_with_warnings": "Completed with partial coverage warnings",
  "scan.partial": "Completed with partial engine coverage",
  "scan.cancelled": "Scan stopped by workspace operator",
  "scan.failed": "Scan run interrupted by failure",
  "scan.rejected": "Blocked by SSRF or scope policy",
  "scan.expired": "Scan budget time cap reached",
};

export function getProfileManifest(profileId: string): ScanProfileDefinition {
  return SCAN_PROFILES.find((p) => p.id === profileId) || SCAN_PROFILES[0];
}

export function parseExclusionList(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function serializeExclusionList(items: readonly string[]): string {
  return items.join(", ");
}

export function formatTelemetryEventLabel(rawType: string | undefined): string {
  if (!rawType) return "Telemetry event recorded";
  const normalized = rawType.trim().toLowerCase();
  const mapped = TELEMETRY_EVENT_LABELS[normalized];
  if (mapped) return mapped;
  const cleaned = normalized.replace(/[._]+/g, " ").trim();
  if (!cleaned) return "Telemetry event recorded";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function formatElapsedTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatDurationCompact(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const remSec = Math.round(seconds % 60);
  return `${mins}m ${String(remSec).padStart(2, "0")}s`;
}
