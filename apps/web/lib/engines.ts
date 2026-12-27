import type { ScoreCategoryKey } from "./scoring";

export type EngineId =
  | "security_config"
  | "frontend_browser"
  | "backend_runtime"
  | "api_contract"
  | "db_security"
  | "performance_cwv"
  | "seo_indexability"
  | "accessibility"
  | "content_trust"
  | "mobile_experience"
  | "browser_compat"
  | "pwa"
  | "infra_dns_tls"
  | "reliability_routing"
  | "privacy_consent";

export type EngineMode = "public" | "deep" | "both";

export interface AuditEngineDefinition {
  readonly id: EngineId;
  readonly number: number;
  readonly name: string;
  readonly shortName: string;
  readonly category: ScoreCategoryKey;
  readonly mode: EngineMode;
  readonly standards: readonly string[];
  readonly summary: string;
  readonly caveat: string;
  readonly aliases: readonly string[];
}

export const AUDIT_ENGINES: readonly AuditEngineDefinition[] = [
  {
    id: "security_config",
    number: 1,
    name: "Security Config & Passive Exposure Checks",
    shortName: "Security Config",
    category: "security",
    mode: "both",
    standards: ["OWASP Top 10:2025", "ASVS 5.0.0", "WSTG", "Passive Exposure"],
    summary: "Security headers, CSP, cookie flags, and passive exposure signatures (open directory indexing; optional Nuclei CLI marked Not tested when absent).",
    caveat: "Non-destructive passive checks only; does not prove absence of unknown vulnerabilities.",
    aliases: ["http_headers", "csp_analysis", "cookies", "zap_nuclei", "nuclei_bounded", "zap_baseline", "mixed_content", "exposure_paths", "redirect_hygiene"],
  },
  {
    id: "frontend_browser",
    number: 2,
    name: "Frontend, Browser & Interaction",
    shortName: "Frontend & DOM",
    category: "frontend_ux",
    mode: "both",
    standards: ["Playwright", "DOM Telemetry"],
    summary: "Rendered console errors, failed network requests, viewport overflow, and synthetic form tests.",
    caveat: "Automated interaction probes cover sampled flows, not exhaustive user journeys.",
    aliases: ["quality_forms", "js_supply_chain", "tech_fingerprint"],
  },
  {
    id: "backend_runtime",
    number: 3,
    name: "Backend Runtime & App Behavior",
    shortName: "Backend Runtime",
    category: "security",
    mode: "both",
    standards: ["Public Probe", "Git SHA Source Review"],
    summary: "Strictly separates public HTTP observations from authorized source, dependency, and log evidence.",
    caveat: "Source/log observations require authorized Deep Audit credentials.",
    aliases: ["session_audit", "auth_boundary", "ssrf_guard"],
  },
  {
    id: "api_contract",
    number: 4,
    name: "API Discovery & Contract Testing",
    shortName: "API Contracts",
    category: "api",
    mode: "both",
    standards: ["OpenAPI 3.2.1", "CORS Policy"],
    summary: "Schema contract checks, undocumented endpoint candidates, and seeded object-level tests.",
    caveat: "Object-level authorization tests require explicitly seeded synthetic staging IDs.",
    aliases: ["api_cors", "openapi_contract"],
  },
  {
    id: "db_security",
    number: 5,
    name: "Database Security & Data Access",
    shortName: "Database RLS & Access",
    category: "security",
    mode: "deep",
    standards: ["Read-Only Metadata", "RLS Policies"],
    summary: "Inspects schema grants, role separation, and RLS coverage with zero raw row export.",
    caveat: "Deep Audit only. Requires a dedicated read-only metadata role with write privileges blocked.",
    aliases: ["db_rls", "db_metadata"],
  },
  {
    id: "performance_cwv",
    number: 6,
    name: "Chromium Lab Core Web Vitals (PerformanceObserver)",
    shortName: "Performance & CWV",
    category: "performance",
    mode: "both",
    standards: ["Chromium PerformanceObserver", "LCP/FCP/CLS/TTFB/TBT"],
    summary: "Chromium Lab Core Web Vitals (PerformanceObserver): LCP, FCP, CLS, TTFB, TBT, render-blocking scripts, and image dimensions.",
    caveat: "Lab measurements from headless Chromium differ from field CrUX p75 real-user metrics.",
    aliases: ["lighthouse", "quality_lh", "performance"],
  },
  {
    id: "seo_indexability",
    number: 7,
    name: "SEO & Indexability",
    shortName: "SEO & Indexing",
    category: "seo",
    mode: "both",
    standards: ["robots.txt", "X-Robots-Tag", "Schema.org"],
    summary: "Detects robots/header/meta conflicts, sitemap errors, canonical drift, and structured data issues.",
    caveat: "robots.txt controls crawler etiquette, never access control or security.",
    aliases: ["quality_seo", "crawl_discovery"],
  },
  {
    id: "accessibility",
    number: 8,
    name: "Accessibility & Inclusive Interaction",
    shortName: "Accessibility",
    category: "accessibility",
    mode: "both",
    standards: ["Offline axe-core", "WCAG 2.0/2.1 A & AA"],
    summary: "Automated offline axe-core rule IDs, affected CSS selectors, and help links paired with manual-review reminders.",
    caveat: "Automated checks never constitute formal WCAG certification; manual review is required.",
    aliases: ["axe", "quality_axe"],
  },
  {
    id: "content_trust",
    number: 9,
    name: "Content Quality & Trust",
    shortName: "Content & Trust",
    category: "frontend_ux",
    mode: "both",
    standards: ["Advisory Review"],
    summary: "Flags placeholder/lorem text, stale copyright/policy dates, and missing legal/contact links.",
    caveat: "Advisory signals require editorial review; false positives may be dismissed with rationale.",
    aliases: ["content_quality"],
  },
  {
    id: "mobile_experience",
    number: 10,
    name: "Mobile Experience",
    shortName: "Mobile UX",
    category: "frontend_ux",
    mode: "both",
    standards: ["Emulated Viewports", "Tap Targets"],
    summary: "Portrait/landscape overflow, tap-target sizing, and sticky-chrome obstruction checks.",
    caveat: "Emulated desktop engines do not replace physical iOS Safari or Android Chrome testing.",
    aliases: ["mobile_ux"],
  },
  {
    id: "browser_compat",
    number: 11,
    name: "Browser Compatibility",
    shortName: "Browser Matrix",
    category: "frontend_ux",
    mode: "both",
    standards: ["Chromium", "Firefox", "WebKit"],
    summary: "Cross-engine smoke matrix recording flaky first-run vs repeat-run diffs and worker image digest.",
    caveat: "Smoke checks cover core rendering and console errors on pinned browser builds.",
    aliases: ["cross_browser"],
  },
  {
    id: "pwa",
    number: 12,
    name: "Progressive Web App",
    shortName: "PWA Posture",
    category: "frontend_ux",
    mode: "both",
    standards: ["Web App Manifest", "Service Worker"],
    summary: "Validates manifest, icons, service-worker scope, stale-cache risks, and offline fallback.",
    caveat: "Classified as applicable, optional, or not_applicable depending on product intent.",
    aliases: ["pwa_check"],
  },
  {
    id: "infra_dns_tls",
    number: 13,
    name: "Infrastructure, DNS & TLS",
    shortName: "DNS, TLS & IaC",
    category: "privacy_infra",
    mode: "both",
    standards: ["DNS/CAA", "TLS 1.3", "HSTS", "Trivy/IaC"],
    summary: "DNS records, CAA, cert chain/expiry, HSTS posture, and uploaded cloud/IaC/Trivy exports.",
    caveat: "Cloud/IaC findings require uploaded read-only configuration exports in Deep mode.",
    aliases: ["tls_probe", "dns_health", "iac_scan"],
  },
  {
    id: "reliability_routing",
    number: 14,
    name: "Reliability, Routing & Error States",
    shortName: "Routing & Errors",
    category: "reliability",
    mode: "both",
    standards: ["HTTP Routing", "Custom 404"],
    summary: "Broken links, redirect loops, custom 404 handling, and synthetic form failure recovery.",
    caveat: "Not load testing, stress testing, or an uptime SLA guarantee.",
    aliases: ["quality_links", "routing_health"],
  },
  {
    id: "privacy_consent",
    number: 15,
    name: "Privacy, Consent & Data Exposure",
    shortName: "Privacy & Consent",
    category: "privacy_infra",
    mode: "both",
    standards: ["Cookie Inventory", "Tracker Audit"],
    summary: "Categorizes cookies, consent controls, third-party trackers, and sensitive URL query values.",
    caveat: "Technical observations only; jurisdiction-specific legal compliance requires counsel review.",
    aliases: ["privacy_audit", "cookie_consent"],
  },
] as const;

export const ENGINE_BY_ID: Readonly<Record<EngineId, AuditEngineDefinition>> = AUDIT_ENGINES.reduce(
  (acc, engine) => {
    acc[engine.id] = engine;
    return acc;
  },
  {} as Record<EngineId, AuditEngineDefinition>
);

const ALIAS_TO_ENGINE: Readonly<Record<string, AuditEngineDefinition>> = AUDIT_ENGINES.reduce(
  (acc, engine) => {
    acc[engine.id] = engine;
    for (const alias of engine.aliases) {
      acc[alias] = engine;
    }
    return acc;
  },
  {} as Record<string, AuditEngineDefinition>
);

export function resolveEngineDefinition(rawKey: string): AuditEngineDefinition | undefined {
  return ALIAS_TO_ENGINE[rawKey.trim().toLowerCase()];
}

export type EvidenceSourceKind =
  | "public_observation"
  | "source_review"
  | "runtime_authenticated"
  | "db_metadata";

export const EVIDENCE_SOURCE_META: Readonly<
  Record<EvidenceSourceKind, { label: string; shortLabel: string; description: string }>
> = {
  public_observation: {
    label: "Public observation",
    shortLabel: "Public",
    description: "Unauthenticated HTTP/DOM observation collected from public endpoints.",
  },
  source_review: {
    label: "Source review (Git SHA)",
    shortLabel: "Source",
    description: "Static reference anchored to a specific repository commit SHA, file, and line.",
  },
  runtime_authenticated: {
    label: "Runtime / authenticated",
    shortLabel: "Runtime",
    description: "Authorized runtime behavior tested with scoped synthetic identities.",
  },
  db_metadata: {
    label: "DB metadata",
    shortLabel: "DB meta",
    description: "Read-only catalog, grant, and RLS policy metadata (zero raw row data).",
  },
};
