export interface SecurityTemplateEntry {
  readonly id: string;
  readonly standard: string;
  readonly name: string;
  readonly mode: "public" | "deep";
  readonly status: "passed" | "failed" | "not_tested" | "skipped";
  readonly version: string;
  readonly note: string;
}

export interface FrontendIssueEntry {
  readonly type: "console_error" | "network_failure" | "overflow" | "synthetic_form";
  readonly route: string;
  readonly detail: string;
  readonly viewport: string;
  readonly status: "failed" | "passed";
}

export interface BackendEvidenceEntry {
  readonly source: "public_observation" | "source_review" | "runtime_authenticated";
  readonly reference: string;
  readonly summary: string;
  readonly gitSha?: string;
}

export interface ApiEndpointEntry {
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly documented: boolean;
  readonly authRequired: boolean;
  readonly status: "matched" | "undocumented" | "mismatch";
  readonly note: string;
}

export interface DbPolicyEntry {
  readonly table: string;
  readonly rlsEnabled: boolean;
  readonly roleGrant: string;
  readonly status: "passed" | "failed" | "not_tested";
  readonly note: string;
}

export interface CwvMetricEntry {
  readonly metric: "LCP" | "CLS" | "TTFB" | "FCP" | "TBT";
  readonly median: string;
  readonly variance: string;
  readonly target: string;
  readonly elementOrSource: string;
  readonly status: "good" | "needs_improvement" | "poor";
}

export interface SeoConflictEntry {
  readonly url: string;
  readonly robotsTxt: string;
  readonly xRobotsTag: string;
  readonly metaRobots: string;
  readonly canonical: string;
  readonly conflict: string | null;
}

export interface AxeRuleEntry {
  readonly ruleId: string;
  readonly impact: "critical" | "serious" | "moderate" | "minor";
  readonly nodes: number;
  readonly summary: string;
  readonly selector: string;
  readonly helpUrl: string;
}

export interface ManualA11yCheck {
  readonly id: string;
  readonly area: "Keyboard" | "Screen reader" | "Zoom & reflow" | "Captions" | "Motion";
  readonly prompt: string;
  readonly status: "needs_review" | "verified" | "not_applicable";
}

export interface ContentTrustEntry {
  readonly id: string;
  readonly route: string;
  readonly signal: string;
  readonly excerpt: string;
  readonly status: "open" | "dismissed";
  readonly dismissalRationale?: string;
}

export interface MobileViewportEntry {
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly orientation: "portrait" | "landscape";
  readonly overflowPx: number;
  readonly smallTapTargets: number;
  readonly stickyObstruction: boolean;
}

export interface BrowserCompatEntry {
  readonly browser: "Chromium" | "Firefox" | "WebKit";
  readonly version: string;
  readonly firstRun: "passed" | "failed" | "flaky";
  readonly repeatRun: "passed" | "failed";
  readonly workerDigest: string;
  readonly note: string;
}

export interface PwaCheckEntry {
  readonly key: string;
  readonly classification: "applicable" | "optional" | "not_applicable";
  readonly status: "passed" | "warning" | "not_applicable";
  readonly detail: string;
}

export interface InfraCheckEntry {
  readonly item: string;
  readonly observed: string;
  readonly status: "passed" | "warning" | "not_tested";
  readonly source: "public_observation" | "iac_export";
}

export interface ReliabilityRouteEntry {
  readonly path: string;
  readonly httpStatus: number;
  readonly hops: number;
  readonly issue: string | null;
}

export interface PrivacyCookieEntry {
  readonly name: string;
  readonly category: "Essential" | "Analytics" | "Marketing" | "Functional";
  readonly thirdParty: boolean;
  readonly expires: string;
  readonly secure: boolean;
  readonly sameSite: string;
  readonly consentBeforeLoad: boolean;
}

export const SECURITY_TEMPLATES_PREVIEW: readonly SecurityTemplateEntry[] = [
  { id: "sec-1", standard: "OWASP Top 10:2025 · A05", name: "HTTP Security Headers (CSP, HSTS, X-Frame)", mode: "public", status: "failed", version: "v1.2.0", note: "CSP includes 'unsafe-inline' on script-src." },
  { id: "sec-2", standard: "ASVS 5.0.0 · V3", name: "Cookie & Session Flags", mode: "public", status: "passed", version: "v1.2.0", note: "Session cookies set Secure, HttpOnly, SameSite=Lax." },
  { id: "sec-3", standard: "WSTG · CONF", name: "ZAP Passive Baseline Rules", mode: "public", status: "passed", version: "v2.15.0", note: "No high-severity passive leaks detected on sampled pages." },
  { id: "sec-4", standard: "Nuclei Safe Pack", name: "Pinned Safe Misconfiguration Templates", mode: "public", status: "skipped", version: "v3.3.1", note: "Skipped remaining 4 templates after target 429 throttle." },
  { id: "sec-5", standard: "OWASP Top 10:2025 · A01", name: "Cross-tenant Object Authorization", mode: "deep", status: "not_tested", version: "v1.0.3", note: "Requires Deep Audit synthetic test identities." },
];

export const FRONTEND_ISSUES_PREVIEW: readonly FrontendIssueEntry[] = [
  { type: "console_error", route: "/pricing", detail: "Unhandled promise rejection when optional analytics script blocked.", viewport: "1440×900", status: "failed" },
  { type: "network_failure", route: "/docs/changelog", detail: "GET /static/legacy-banner.webp returned HTTP 404.", viewport: "1440×900", status: "failed" },
  { type: "overflow", route: "/blog/release-notes", detail: "Horizontal scroll +0px (clean across sampled breakpoints).", viewport: "320×568", status: "passed" },
  { type: "synthetic_form", route: "/contact", detail: "Empty submit showed accessible inline validation error.", viewport: "375×812", status: "passed" },
];

export const BACKEND_EVIDENCE_PREVIEW: readonly BackendEvidenceEntry[] = [
  { source: "public_observation", reference: "GET /api/health", summary: "Returns generic status JSON without framework stack traces." },
  { source: "public_observation", reference: "GET /nonexistent-check", summary: "Custom 404 response omits server version banner." },
  { source: "source_review", reference: "src/middleware/auth.ts:42", gitSha: "a1b2c3d4", summary: "Sample preview reference: session token rotation occurs after MFA challenge." },
  { source: "runtime_authenticated", reference: "POST /api/v1/exports (staging)", summary: "Verified role viewer receives HTTP 403 on workspace export request." },
];

export const API_ENDPOINTS_PREVIEW: readonly ApiEndpointEntry[] = [
  { method: "GET", path: "/api/v1/status", documented: true, authRequired: false, status: "matched", note: "Matches OpenAPI 3.2.1 schema." },
  { method: "GET", path: "/api/v1/orders/{order_id}", documented: true, authRequired: true, status: "matched", note: "Seeded cross-account probe returned 404 mask." },
  { method: "GET", path: "/api/internal/metrics-preview", documented: false, authRequired: true, status: "undocumented", note: "Observed from frontend bundle; absent from uploaded OpenAPI spec." },
  { method: "POST", path: "/api/v1/leads", documented: true, authRequired: false, status: "mismatch", note: "Returns HTTP 200 instead of documented HTTP 201 Created." },
];

export const DB_POLICIES_PREVIEW: readonly DbPolicyEntry[] = [
  { table: "public.workspaces", rlsEnabled: true, roleGrant: "SELECT only (metadata role)", status: "passed", note: "Tenant isolation policy references current workspace_id." },
  { table: "public.audit_reports", rlsEnabled: false, roleGrant: "SELECT only (metadata role)", status: "failed", note: "Sample finding: RLS disabled; verify access exclusively via API layer." },
  { table: "public.scan_jobs", rlsEnabled: true, roleGrant: "No row access requested", status: "passed", note: "Metadata inspection confirmed zero write privileges on audit role." },
];

export const CWV_METRICS_PREVIEW: readonly CwvMetricEntry[] = [
  { metric: "LCP", median: "2.1 s", variance: "±0.18 s (n=3)", target: "≤ 2.5 s", elementOrSource: "hero-heading (h1) · preload webfont", status: "good" },
  { metric: "CLS", median: "0.04", variance: "±0.01 (n=3)", target: "≤ 0.10", elementOrSource: "footer badge shift on late image", status: "good" },
  { metric: "TTFB", median: "310 ms", variance: "±42 ms (n=3)", target: "≤ 800 ms", elementOrSource: "edge cache HIT on HTML document", status: "good" },
  { metric: "FCP", median: "1.4 s", variance: "±0.12 s (n=3)", target: "≤ 1.8 s", elementOrSource: "inline critical stylesheet", status: "good" },
  { metric: "TBT", median: "240 ms", variance: "±55 ms (n=3)", target: "≤ 200 ms", elementOrSource: "third-party analytics bundle hydration", status: "needs_improvement" },
];

export const SEO_CONFLICTS_PREVIEW: readonly SeoConflictEntry[] = [
  { url: "/", robotsTxt: "Allow: /", xRobotsTag: "(none)", metaRobots: "index, follow", canonical: "https://example.com/", conflict: null },
  { url: "/pricing", robotsTxt: "Allow: /pricing", xRobotsTag: "noindex", metaRobots: "index, follow", canonical: "https://example.com/pricing", conflict: "X-Robots-Tag noindex conflicts with meta robots index." },
  { url: "/admin-preview", robotsTxt: "Disallow: /admin-preview", xRobotsTag: "(none)", metaRobots: "(none)", canonical: "—", conflict: "Listed in sitemap.xml despite Disallow rule (note: robots.txt ≠ access control)." },
];

export const AXE_RULES_PREVIEW: readonly AxeRuleEntry[] = [
  { ruleId: "color-contrast", impact: "serious", nodes: 3, summary: "Secondary muted timestamp falls below 4.5:1 against elevated card surface.", selector: ".footer-meta span", helpUrl: "https://dequeuniversity.com/rules/axe/4.10/color-contrast" },
  { ruleId: "label", impact: "critical", nodes: 1, summary: "Newsletter email input lacks an associated <label> or aria-label.", selector: "form#newsletter input[type='email']", helpUrl: "https://dequeuniversity.com/rules/axe/4.10/label" },
];

export const MANUAL_A11Y_CHECKLIST_PREVIEW: readonly ManualA11yCheck[] = [
  { id: "m-kb", area: "Keyboard", prompt: "Complete primary task flow using Tab, Shift+Tab, Enter, Space, Arrows, and Escape with visible focus.", status: "needs_review" },
  { id: "m-sr", area: "Screen reader", prompt: "Verify landmarks, heading hierarchy, form error announcements, and dynamic status updates in NVDA/VoiceOver.", status: "needs_review" },
  { id: "m-zoom", area: "Zoom & reflow", prompt: "Verify no clipped text or horizontal scroll at 200% zoom and 320px CSS width.", status: "verified" },
  { id: "m-cap", area: "Captions", prompt: "Confirm prerecorded video/audio media provides accurate synchronized captions and transcripts.", status: "not_applicable" },
  { id: "m-mot", area: "Motion", prompt: "Verify prefers-reduced-motion disables non-essential transitions and animated feedback.", status: "verified" },
];

export const CONTENT_TRUST_PREVIEW: readonly ContentTrustEntry[] = [
  { id: "ct-1", route: "/terms", signal: "Stale copyright year", excerpt: "© 2023 Example Corp. All rights reserved.", status: "open" },
  { id: "ct-2", route: "/about/draft", signal: "Placeholder copy detected", excerpt: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.", status: "open" },
  { id: "ct-3", route: "/contact", signal: "Missing physical/legal policy link", excerpt: "No privacy notice link directly beside lead submission form.", status: "open" },
];

export const MOBILE_VIEWPORTS_PREVIEW: readonly MobileViewportEntry[] = [
  { label: "Small mobile", width: 320, height: 568, orientation: "portrait", overflowPx: 0, smallTapTargets: 2, stickyObstruction: false },
  { label: "Standard mobile", width: 375, height: 812, orientation: "portrait", overflowPx: 0, smallTapTargets: 1, stickyObstruction: false },
  { label: "Large mobile (landscape)", width: 844, height: 390, orientation: "landscape", overflowPx: 0, smallTapTargets: 0, stickyObstruction: true },
];

export const BROWSER_COMPAT_PREVIEW: readonly BrowserCompatEntry[] = [
  { browser: "Chromium", version: "131 (worker digest sha256:88f2…19c)", firstRun: "passed", repeatRun: "passed", workerDigest: "sha256:88f29e04119c", note: "Zero console errors." },
  { browser: "Firefox", version: "133 (worker digest sha256:71b4…02a)", firstRun: "flaky", repeatRun: "passed", workerDigest: "sha256:71b4c8d1002a", note: "First run timed out loading font subset; repeat passed." },
  { browser: "WebKit", version: "18.1 (worker digest sha256:44e0…7f5)", firstRun: "passed", repeatRun: "passed", workerDigest: "sha256:44e01b9837f5", note: "Date-picker fallback verified." },
];

export const PWA_CHECKS_PREVIEW: readonly PwaCheckEntry[] = [
  { key: "Web App Manifest", classification: "optional", status: "passed", detail: "manifest.webmanifest valid with name, short_name, and theme_color." },
  { key: "App Icons (192/512)", classification: "optional", status: "warning", detail: "Maskable 512×512 icon not declared." },
  { key: "Service Worker Scope", classification: "applicable", status: "warning", detail: "SW caches HTML routes with stale-while-revalidate; review logout cache eviction." },
  { key: "Offline Fallback Page", classification: "not_applicable", status: "not_applicable", detail: "Authenticated console requires live workspace API connectivity." },
];

export const INFRA_CHECKS_PREVIEW: readonly InfraCheckEntry[] = [
  { item: "TLS Certificate Chain", observed: "TLS 1.3 · expires in 68 days (valid chain)", status: "passed", source: "public_observation" },
  { item: "HSTS Header", observed: "max-age=31536000; includeSubDomains", status: "passed", source: "public_observation" },
  { item: "CAA DNS Record", observed: "Missing CAA restriction record", status: "warning", source: "public_observation" },
  { item: "Trivy / IaC Export", observed: "No uploaded export for this run", status: "not_tested", source: "iac_export" },
];

export const RELIABILITY_ROUTES_PREVIEW: readonly ReliabilityRouteEntry[] = [
  { path: "/", httpStatus: 200, hops: 0, issue: null },
  { path: "/docs/old-guide", httpStatus: 301, hops: 3, issue: "3-hop redirect chain before destination 200." },
  { path: "/static/legacy-banner.webp", httpStatus: 404, hops: 0, issue: "Broken asset referenced on /docs/changelog." },
  { path: "/does-not-exist-wa-probe", httpStatus: 404, hops: 0, issue: "Custom 404 page renders cleanly with recovery navigation." },
];

export const PRIVACY_COOKIES_PREVIEW: readonly PrivacyCookieEntry[] = [
  { name: "wa_session", category: "Essential", thirdParty: false, expires: "Session", secure: true, sameSite: "Lax", consentBeforeLoad: false },
  { name: "_ga_sample", category: "Analytics", thirdParty: true, expires: "13 months", secure: true, sameSite: "Lax", consentBeforeLoad: true },
  { name: "theme_pref", category: "Functional", thirdParty: false, expires: "1 year", secure: true, sameSite: "Lax", consentBeforeLoad: false },
];
