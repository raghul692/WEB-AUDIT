export type WorkbenchCaseId = "cors" | "csp" | "cwv" | "coverage";

export interface WorkbenchNavItem {
  readonly id: WorkbenchCaseId;
  readonly code: string;
  readonly title: string;
  readonly badge: string;
  readonly tone: "high" | "verified" | "untested";
}

export interface CwvMetricSample {
  readonly metric: string;
  readonly valueLabel: string;
  readonly thresholdLabel: string;
  readonly fillPercent: number;
}

export interface TopologyStage {
  readonly id: "preflight" | "egress" | "worker" | "artifacts";
  readonly step: string;
  readonly title: string;
  readonly boundary: string;
  readonly summary: string;
  readonly invariants: readonly string[];
}

export type EngineCategory = "all" | "security" | "performance" | "ux" | "deep";

export interface CatalogExplorerItem {
  readonly catalogId: string;
  readonly adapter: string;
  readonly name: string;
  readonly category: Exclude<EngineCategory, "all">;
  readonly summary: string;
  readonly activeInPublic: boolean;
}

export const WORKBENCH_ITEMS: readonly WorkbenchNavItem[] = [
  {
    id: "cors",
    code: "HTTP-CORS-004",
    title: "Wildcard origin + credentials",
    badge: "Confirmed",
    tone: "high",
  },
  {
    id: "csp",
    code: "HTTP-CSP-002",
    title: "Missing frame-ancestors",
    badge: "Likely",
    tone: "high",
  },
  {
    id: "cwv",
    code: "PERF-CWV",
    title: "Chromium Lab Metrics",
    badge: "Lab probe",
    tone: "verified",
  },
  {
    id: "coverage",
    code: "A11Y / COV",
    title: "axe-core & Not tested",
    badge: "84% Cov",
    tone: "untested",
  },
] as const;

export const SAMPLE_CWV_METRICS: readonly CwvMetricSample[] = [
  { metric: "TTFB", valueLabel: "310 ms", thresholdLabel: "<= 1800 ms", fillPercent: 18 },
  { metric: "FCP", valueLabel: "1.10 s", thresholdLabel: "<= 1800 ms", fillPercent: 61 },
  { metric: "LCP", valueLabel: "2.20 s", thresholdLabel: "<= 2500 ms", fillPercent: 84 },
  { metric: "CLS", valueLabel: "0.04", thresholdLabel: "<= 0.10", fillPercent: 40 },
  { metric: "TBT", valueLabel: "140 ms", thresholdLabel: "<= 200 ms", fillPercent: 70 },
] as const;

export const TOPOLOGY_STAGES: readonly TopologyStage[] = [
  {
    id: "preflight",
    step: "01",
    title: "URL Canonicalization & 422 Gate",
    boundary: "FastAPI Control Plane",
    summary:
      "Targets are canonicalized and validated synchronously before queueing. Loopback, RFC1918, and cloud metadata destinations fail immediately with HTTP 422.",
    invariants: [
      "Default ports stripped & scheme restricted to http/https",
      "Embedded URL credentials rejected at perimeter",
      "Scope snapshot frozen at scan dispatch",
    ],
  },
  {
    id: "egress",
    step: "02",
    title: "Internal Network & Egress Proxy",
    boundary: "worker_net (internal) -> egress-proxy:8888",
    summary:
      "Public workers have no direct internet route. Every HTTP request and redirect hop resolves through egress-proxy with IP pinning against DNS rebinding.",
    invariants: [
      "127.0.0.0/8, 10.0.0.0/8, 172.16/12, 192.168/16 blocked",
      "169.254.169.254 metadata endpoint & ::1 blocked",
      "Max 5 redirects · 5 MiB response cap",
    ],
  },
  {
    id: "worker",
    step: "03",
    title: "Secretless Read-Only Worker",
    boundary: "worker-public (cap_drop: ALL)",
    summary:
      "Playwright browsers and passive adapters execute in an ephemeral read-only container carrying zero database URLs, S3 keys, or encryption secrets.",
    invariants: [
      "Zero DATABASE_URL, SECRET_KEY, or S3 credentials mounted",
      "Offline axe-core v4.14.1 verified via SHA-256 at build",
      "100 pages · depth 4 · 500 requests · 15-min ceiling",
    ],
  },
  {
    id: "artifacts",
    step: "04",
    title: "Redaction, Scoring & Frozen PDF",
    boundary: "PostgreSQL RLS + S3 Storage",
    summary:
      "Sensitive headers and tokens are scrubbed inline before storage. Posture Index stays separate from Coverage %, and frozen PDFs embed immutable SHA-256 digests.",
    invariants: [
      "Authorization, Cookie & tokens masked as [REDACTED]",
      "Workspace tables protected by FORCE ROW LEVEL SECURITY",
      "X-Report-SHA256 & expiring passphrase share links",
    ],
  },
] as const;

export const BOUNDED_BUDGETS = [
  { label: "Page ceiling", value: "100 pages", detail: "Same-origin crawl cap" },
  { label: "Link depth", value: "4 hops", detail: "Immutable scope snapshot" },
  { label: "Request budget", value: "500 req", detail: "2 concurrent per host" },
  { label: "Wall-clock cap", value: "15 min", detail: "5 MiB max response size" },
] as const;

export interface Engine3DLayer {
  readonly id: Exclude<EngineCategory, "all">;
  readonly layerNum: string;
  readonly title: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly activeInPublic: boolean;
  readonly accentTone: "amber" | "teal" | "blue" | "muted";
}

export const ENGINE_3D_LAYERS: readonly Engine3DLayer[] = [
  {
    id: "security",
    layerNum: "LAYER 04",
    title: "Security & Exposure Plane",
    shortLabel: "Security & TLS",
    subtitle: "Passive HTTP headers, TLS/CAA posture, and open-directory signatures.",
    activeInPublic: true,
    accentTone: "amber",
  },
  {
    id: "performance",
    layerNum: "LAYER 03",
    title: "Performance, A11y & SEO Plane",
    shortLabel: "Lab CWV & A11y",
    subtitle: "Chromium PerformanceObserver metrics, offline axe-core v4.14.1, and SEO.",
    activeInPublic: true,
    accentTone: "teal",
  },
  {
    id: "ux",
    layerNum: "LAYER 02",
    title: "Browser Matrix & Privacy Plane",
    shortLabel: "Browsers & UX",
    subtitle: "Pinned Chromium, Firefox, and WebKit smoke checks, routing, and cookies.",
    activeInPublic: true,
    accentTone: "blue",
  },
  {
    id: "deep",
    layerNum: "LAYER 01",
    title: "Deep & Optional Plane",
    shortLabel: "Deep (Disabled)",
    subtitle: "Off by default (SCAN_DEEP_ENABLED, ACTIVE_SECURITY_TESTS_ENABLED, AI_ENABLED = false).",
    activeInPublic: false,
    accentTone: "muted",
  },
] as const;

export const ENGINE_CATALOG_ITEMS: readonly CatalogExplorerItem[] = [
  {
    catalogId: "#01",
    adapter: "zap_nuclei",
    name: "Passive security & exposure signatures",
    category: "security",
    summary: "Detects open directory indexing; optional Nuclei CLI is marked Not tested when disabled.",
    activeInPublic: true,
  },
  {
    catalogId: "Adapter",
    adapter: "http_headers",
    name: "Security headers, CORS & mixed content",
    category: "security",
    summary: "Evaluates CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy, and cookies.",
    activeInPublic: true,
  },
  {
    catalogId: "#13",
    adapter: "dns_tls",
    name: "Infrastructure, DNS, CAA & TLS",
    category: "security",
    summary: "Inspects DNS records, CAA rules, certificate chain validity, and TLS negotiation.",
    activeInPublic: true,
  },
  {
    catalogId: "#03",
    adapter: "backend_runtime",
    name: "Backend runtime HTTP boundary",
    category: "security",
    summary: "Records public HTTP runtime behavior separately from source or log access.",
    activeInPublic: true,
  },
  {
    catalogId: "#06",
    adapter: "lighthouse",
    name: "Chromium Lab Core Web Vitals",
    category: "performance",
    summary: "Measures TTFB, FCP, LCP, CLS, and TBT via PerformanceObserver (lab only, not CrUX).",
    activeInPublic: true,
  },
  {
    catalogId: "#08",
    adapter: "axe",
    name: "Accessibility (offline axe-core v4.14.1)",
    category: "performance",
    summary: "Runs pinned WCAG 2.0/2.1 A & AA rules with explicit manual-review reminders.",
    activeInPublic: true,
  },
  {
    catalogId: "#07",
    adapter: "seo",
    name: "SEO & indexability matrix",
    category: "performance",
    summary: "Flags robots.txt, X-Robots-Tag, canonical drift, and metadata conflicts.",
    activeInPublic: true,
  },
  {
    catalogId: "Adapter",
    adapter: "crawler",
    name: "Bounded same-origin crawler",
    category: "performance",
    summary: "Discovers up to 100 same-origin routes inside depth 4 and 500-request limits.",
    activeInPublic: true,
  },
  {
    catalogId: "#02 / #10",
    adapter: "browser",
    name: "Frontend DOM & mobile viewports",
    category: "ux",
    summary: "Captures console errors, failed requests, horizontal overflow, and viewport posture.",
    activeInPublic: true,
  },
  {
    catalogId: "#11",
    adapter: "compatibility",
    name: "Cross-browser smoke matrix",
    category: "ux",
    summary: "Verifies rendering parity across pinned Chromium, Firefox, and WebKit builds.",
    activeInPublic: true,
  },
  {
    catalogId: "#14",
    adapter: "reliability",
    name: "Reliability, routing & custom 404",
    category: "ux",
    summary: "Checks broken links, redirect chains, and missing-route status handling.",
    activeInPublic: true,
  },
  {
    catalogId: "#12 / #15 / #09",
    adapter: "pwa · privacy · content_trust",
    name: "PWA, trackers & content trust",
    category: "ux",
    summary: "Classifies manifest/SW posture, cookie inventory, trackers, and advisory trust cues.",
    activeInPublic: true,
  },
  {
    catalogId: "#04",
    adapter: "deep_audit",
    name: "API discovery & OpenAPI 3.2.1 contracts",
    category: "deep",
    summary: "Disabled by default (SCAN_DEEP_ENABLED=false); requires verified Deep target.",
    activeInPublic: false,
  },
  {
    catalogId: "#05",
    adapter: "deep_audit",
    name: "Database security & RLS metadata",
    category: "deep",
    summary: "Disabled by default; inspects read-only catalog grants with zero row export.",
    activeInPublic: false,
  },
  {
    catalogId: "#16",
    adapter: "cloud_iac",
    name: "Cloud & IaC export analyzer",
    category: "deep",
    summary: "Disabled by default; evaluates uploaded read-only infrastructure exports.",
    activeInPublic: false,
  },
  {
    catalogId: "Flags",
    adapter: "nuclei · ai_remediation",
    name: "Active security tests & LLM remediation",
    category: "deep",
    summary: "ACTIVE_SECURITY_TESTS_ENABLED=false and AI_ENABLED=false in default production config.",
    activeInPublic: false,
  },
] as const;
