export interface WorkerPoolPreview {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly concurrency: string;
  readonly status: "preview_nominal" | "preview_degraded" | "preview_paused";
  readonly queueDepth: number;
  readonly imageDigest: string;
}

export interface CircuitBreakerPreview {
  readonly id: string;
  readonly scope: "global" | "domain" | "tenant" | "engine";
  readonly target: string;
  readonly state: "closed" | "open" | "half_open";
  readonly reason: string;
  readonly updatedAtUtc: string;
}

export interface DlqJobPreview {
  readonly id: string;
  readonly jobType: string;
  readonly workspace: string;
  readonly attempts: number;
  readonly failureReason: string;
  readonly staleSinceUtc: string;
}

export interface AbuseReportPreview {
  readonly id: string;
  readonly targetDomain: string;
  readonly reporter: string;
  readonly status: "open" | "blocked" | "dismissed";
  readonly summary: string;
  readonly reportedAtUtc: string;
}

export interface RulePackPreview {
  readonly id: string;
  readonly component: string;
  readonly version: string;
  readonly digest: string;
  readonly goldenFixtureStatus: "passed" | "review_needed";
  readonly updatedAtUtc: string;
}

export const WORKER_POOLS_PREVIEW: readonly WorkerPoolPreview[] = [
  { id: "pool-fast", name: "http-tls-fast", role: "Headers, TLS, DNS & CORS probes", concurrency: "8 slots", status: "preview_nominal", queueDepth: 3, imageDigest: "sha256:9c12ab4401fe" },
  { id: "pool-browser", name: "playwright-browser", role: "DOM, CWV, axe-core & screenshots", concurrency: "2 slots", status: "preview_degraded", queueDepth: 9, imageDigest: "sha256:88f29e04119c" },
  { id: "pool-pdf", name: "report-pdf-worker", role: "Frozen HTML-to-PDF rendering", concurrency: "2 slots", status: "preview_nominal", queueDepth: 1, imageDigest: "sha256:31de8b7720aa" },
  { id: "pool-deep", name: "deep-source-ro", role: "Authorized Git SHA & DB metadata", concurrency: "1 slot", status: "preview_paused", queueDepth: 0, imageDigest: "sha256:77b011ca49e2" },
];

export const CIRCUIT_BREAKERS_PREVIEW: readonly CircuitBreakerPreview[] = [
  { id: "cb-global", scope: "global", target: "All active scan dispatch", state: "closed", reason: "Normal bounded throughput", updatedAtUtc: "2026-12-20 14:00 UTC" },
  { id: "cb-domain-1", scope: "domain", target: "throttled-target.example", state: "open", reason: "Repeated HTTP 429 refusal responses", updatedAtUtc: "2026-12-20 13:48 UTC" },
  { id: "cb-engine-1", scope: "engine", target: "nuclei_bounded", state: "half_open", reason: "Testing 1 canary run after timeout spike", updatedAtUtc: "2026-12-20 13:55 UTC" },
];

export const DLQ_JOBS_PREVIEW: readonly DlqJobPreview[] = [
  { id: "dlq-901", jobType: "render_pdf_artifact", workspace: "example-primary", attempts: 4, failureReason: "Headless renderer exited 137 (OOM ceiling)", staleSinceUtc: "2026-12-20 11:20 UTC" },
  { id: "dlq-902", jobType: "webhook_delivery", workspace: "release-staging", attempts: 5, failureReason: "TLS handshake timeout on destination endpoint", staleSinceUtc: "2026-12-20 12:41 UTC" },
];

export const ABUSE_REPORTS_PREVIEW: readonly AbuseReportPreview[] = [
  { id: "ab-14", targetDomain: "unverified-bank.example", reporter: "abuse-inbox@example.com", status: "blocked", summary: "Reported unauthorized scan attempt; added to egress blocklist.", reportedAtUtc: "2026-12-18 09:30 UTC" },
  { id: "ab-15", targetDomain: "rate-limited-shop.example", reporter: "ops@rate-limited-shop.example", status: "open", summary: "Requested lower request-rate cap during peak traffic window.", reportedAtUtc: "2026-12-20 06:15 UTC" },
];

export const RULE_PACKS_PREVIEW: readonly RulePackPreview[] = [
  { id: "rp-owasp", component: "Security Config (OWASP/ASVS)", version: "v1.2.0", digest: "sha256:aa190f28b712", goldenFixtureStatus: "passed", updatedAtUtc: "2026-12-10 UTC" },
  { id: "rp-nuclei", component: "Nuclei Safe Templates", version: "v3.3.1", digest: "sha256:cc41e0981f04", goldenFixtureStatus: "passed", updatedAtUtc: "2026-12-14 UTC" },
  { id: "rp-axe", component: "axe-core Rule Engine", version: "v4.10.0", digest: "sha256:ee721a4c93d1", goldenFixtureStatus: "passed", updatedAtUtc: "2026-12-08 UTC" },
  { id: "rp-formula", component: "Security Posture Index Formula", version: "1.1.0-proposed", digest: "sha256:55b8d220a8e9", goldenFixtureStatus: "review_needed", updatedAtUtc: "2026-12-19 UTC" },
];
