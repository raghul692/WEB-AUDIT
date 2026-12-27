import { resolveEngineDefinition } from "./engines";

const ENGINE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  http_headers: "HTTP Security Headers",
  session_audit: "Session & Cookie Audit",
  tls_probe: "TLS & Cipher Suite",
  api_cors: "CORS & Origin Policy",
  quality_axe: "Accessibility Checks",
  axe: "Accessibility (Offline axe-core)",
  quality_lh: "Performance & Core Web Vitals",
  lighthouse: "Chromium Lab Core Web Vitals (PerformanceObserver)",
  zap_nuclei: "Passive Security & Exposure",
  quality_seo: "Technical SEO & Metadata",
  quality_links: "Broken Links & Redirects",
  quality_forms: "Forms & Input Hygiene",
  crawl_discovery: "Discovery & Sitemap Crawl",
  dns_health: "DNS & Email Auth Records",
  csp_analysis: "Content Security Policy",
  cookies: "Cookie Security Flags",
  mixed_content: "Mixed Content Check",
  exposure_paths: "Sensitive Path Exposure",
  js_supply_chain: "Client Script Integrity",
  auth_boundary: "Auth & Access Boundary",
  nuclei_bounded: "Bounded Template Checks",
  zap_baseline: "Passive Web Baseline",
  ssrf_guard: "SSRF & Egress Guard",
  redirect_hygiene: "Open Redirect Checks",
  tech_fingerprint: "Technology Inventory",
  db_rls: "Database RLS & Access",
  db_metadata: "Database Metadata & Grants",
  openapi_contract: "OpenAPI 3.2.1 Contracts",
  content_quality: "Content Quality & Trust",
  mobile_ux: "Mobile Experience",
  cross_browser: "Browser Compatibility",
  pwa_check: "Progressive Web App",
  iac_scan: "Cloud / IaC Config Review",
  privacy_audit: "Privacy, Consent & Trackers",
  cookie_consent: "Cookie & Consent Controls",
  routing_health: "Reliability & Error Routing",
};

const FORMULA_PREFIXES = new Set(["=", "+", "-", "@", "\t", "\r"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Safely unwraps list payloads returned as `T[]`, `{ items: T[] }`, or `{ data: T[] }`.
 * Throws explicitly on unexpected shapes so callers surface a recoverable error state.
 */
export function normalizeList<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (!isRecord(payload)) {
    throw new Error("Expected a list response from the server.");
  }
  if (Array.isArray(payload.items)) {
    return payload.items as T[];
  }
  if (Array.isArray(payload.data)) {
    return payload.data as T[];
  }
  throw new Error("Server response is missing an items or data list.");
}

const ACRONYMS: Readonly<Record<string, string>> = {
  tls: "TLS",
  owasp: "OWASP",
  graphql: "GraphQL",
  cors: "CORS",
  csp: "CSP",
  http: "HTTP",
  https: "HTTPS",
  api: "API",
  sql: "SQL",
  rls: "RLS",
  jwt: "JWT",
  dns: "DNS",
  ssrf: "SSRF",
  hsts: "HSTS",
  xss: "XSS",
  ssti: "SSTI",
  idor: "IDOR",
  csrf: "CSRF",
  sdk: "SDK",
  pdf: "PDF",
};

function toTitleCase(raw: string): string {
  return raw
    .trim()
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      return ACRONYMS[lower] || lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

export function formatEngineName(key: string): string {
  const normalized = key.trim().toLowerCase();
  if (!normalized) return "Unknown Engine";
  const mapped = ENGINE_DISPLAY_NAMES[normalized];
  if (mapped) return mapped;
  const def = resolveEngineDefinition(normalized);
  if (def) return def.shortName;
  return toTitleCase(normalized);
}

const DNS_METHOD_LABELS: Readonly<Record<string, string>> = {
  dns_txt: "DNS TXT ownership",
  http_file: "HTTP well-known file",
  meta_tag: "HTML meta tag",
  manual: "Manual operator review",
};

export function formatDnsMethod(method: string | null | undefined): string {
  if (!method) return "Unverified";
  const key = method.trim().toLowerCase();
  return DNS_METHOD_LABELS[key] || toTitleCase(key);
}

const SCAN_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Pending",
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  completed_with_warnings: "Completed with warnings",
  partial: "Partial coverage",
  failed: "Failed",
  cancelled: "Cancelled",
  canceled: "Cancelled",
  expired: "Expired",
  rejected: "Rejected",
  blocked: "Blocked",
};

export function formatScanStatus(status: string | null | undefined): string {
  if (!status) return "Unknown";
  const key = status.trim().toLowerCase();
  return SCAN_STATUS_LABELS[key] || toTitleCase(key);
}

const CHECK_STATE_LABELS: Readonly<Record<string, string>> = {
  planned: "Planned",
  running: "Running",
  passed: "Passed",
  completed: "Completed",
  failed: "Failed",
  skipped: "Skipped",
  not_applicable: "Not applicable",
  not_tested: "Not tested",
};

export function formatCheckState(state: string | null | undefined): string {
  if (!state) return "Not tested";
  const key = state.trim().toLowerCase();
  return CHECK_STATE_LABELS[key] || toTitleCase(key);
}

export function formatEngineOutcome(
  state: string | null | undefined,
  findingsCount?: number
): string {
  const key = (state || "").trim().toLowerCase();
  if (key === "completed" && typeof findingsCount === "number") {
    return findingsCount > 0 ? "Findings detected" : "Passed";
  }
  return formatCheckState(state);
}

const STOP_REASON_LABELS: Readonly<Record<string, string>> = {
  policy_rejection: "Policy rejection",
  budget_exhaustion: "Budget exhaustion",
  target_refusal_429: "Target refusal (HTTP 429)",
  target_refusal_503: "Target unavailable (HTTP 503)",
  infra_failure: "Infrastructure failure",
  user_cancellation: "Cancelled by operator",
  auth_expiry: "Authentication expired",
  circuit_breaker: "Circuit breaker tripped",
  scope_revoked: "Domain proof revoked",
};

export function formatStopReason(reason: string | null | undefined): string | null {
  if (!reason) return null;
  const key = reason.trim().toLowerCase();
  return STOP_REASON_LABELS[key] || toTitleCase(key);
}

export function formatDateIst(value: string | Date | null | undefined): string {
  const date = parseValidDate(value);
  if (!date) return "N/A";
  const formatted = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(date);
  return `${formatted} IST`;
}

function parseValidDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Formats a date/timestamp explicitly as `YYYY-MM-DD HH:mm UTC` or `N/A`.
 */
export function formatDateUtc(value: string | Date | null | undefined): string {
  const date = parseValidDate(value);
  if (!date) return "N/A";
  const yyyy = date.getUTCFullYear();
  const mm = pad2(date.getUTCMonth() + 1);
  const dd = pad2(date.getUTCDate());
  const hh = pad2(date.getUTCHours());
  const min = pad2(date.getUTCMinutes());
  return `${yyyy}-${mm}-${dd} ${hh}:${min} UTC`;
}

/**
 * Formats a short UTC calendar date (`19 Dec 2026 UTC`) using `en-IN` grouping or `N/A`.
 */
export function formatDateShort(value: string | Date | null | undefined): string {
  const date = parseValidDate(value);
  if (!date) return "N/A";
  const formatted = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
  return `${formatted} UTC`;
}

/**
 * Neutralizes spreadsheet formula injection prefixes and quotes safely per RFC 4180.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = raw.length > 0 && FORMULA_PREFIXES.has(raw[0]) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  const noun = count === 1 ? singular : plural || `${singular}s`;
  return `${count} ${noun}`;
}
