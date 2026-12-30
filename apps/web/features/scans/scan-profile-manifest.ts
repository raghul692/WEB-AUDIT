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
    summary: "Bounded crawl, headers, TLS, DOM, accessibility & Core Web Vitals.",
    durationEstimate: "~3 min",
    engineCountLabel: "13 public engines",
    includedEngines: [
      "Security Config",
      "TLS & Ciphers",
      "Frontend & DOM",
      "Performance & CWV",
      "Accessibility",
      "SEO & Indexing",
      "Privacy & Consent",
      "Reliability & Routing",
    ],
    safetyNote: "Non-destructive read-only inspection on public routes.",
  },
  {
    id: "passive-headers",
    mode: "public",
    name: "Passive Headers & TLS",
    summary: "Rapid cryptographic posture, HSTS, CSP, and cookie security probe.",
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
    summary: "Full public suite plus verified-domain API contracts, auth & RLS checks.",
    durationEstimate: "~8 min",
    engineCountLabel: "All 15 engines",
    includedEngines: [
      "Security Config",
      "Backend Runtime",
      "API Contracts",
      "Database RLS & Access",
      "Frontend & DOM",
      "Performance & CWV",
      "Accessibility",
      "Cloud & Privacy",
    ],
    safetyNote: "Requires DNS TXT or .well-known ownership proof before dispatch.",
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
  { value: "10", label: "10 pages", hint: "Spot-check" },
  { value: "25", label: "25 pages", hint: "Recommended" },
  { value: "50", label: "50 pages", hint: "Extended" },
  { value: "100", label: "100 pages", hint: "Max cap" },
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
  { key: "performance_cwv", label: "Performance & CWV", scope: "LCP · CLS · TTFB" },
  { key: "accessibility", label: "Accessibility", scope: "WCAG 2.2 AA" },
  { key: "seo_indexability", label: "SEO & Indexing", scope: "Robots & Meta" },
  { key: "api_contract", label: "API Contracts", scope: "CORS & OpenAPI" },
  { key: "privacy_consent", label: "Privacy & Consent", scope: "Trackers & Cookies" },
  { key: "reliability_routing", label: "Reliability", scope: "Redirects & 4xx" },
];

const TELEMETRY_EVENT_LABELS: Readonly<Record<string, string>> = {
  "scan.queued": "Scan queued for worker dispatch",
  "scan.validating": "SSRF & scope guardrails validated",
  "scan.discovering": "Same-origin route discovery started",
  "scan.scanning": "Parallel audit engines dispatched",
  "scan.normalizing": "Findings normalized & Posture Index scored",
  "scan.reporting": "Deterministic PDF dossier compiled",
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
