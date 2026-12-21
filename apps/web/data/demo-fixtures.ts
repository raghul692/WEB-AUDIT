import type { CodeLine } from "@/components/ui/code-well";

export interface DemoEngineItem {
  readonly name: string;
  readonly time: string;
  readonly status: "done" | "untested";
}

export interface DemoFinding {
  readonly id: string;
  readonly ruleId: string;
  readonly title: string;
  readonly severity: "critical" | "high" | "medium";
  readonly verification: "confirmed" | "likely";
  readonly asset: string;
  readonly evidence: readonly CodeLine[];
  readonly diff: readonly CodeLine[];
}

export interface DemoSnapshotFinding {
  readonly id: string;
  readonly title: string;
  readonly severity: "critical" | "high" | "medium";
  readonly verification: "confirmed" | "likely";
  readonly evidence: readonly CodeLine[];
}

export interface ScheduleItem {
  readonly id: string;
  readonly name: string;
  readonly target: string;
  readonly mode: string;
  readonly cadence: string;
  readonly blackout: string;
  readonly nextRun: string;
  readonly active: boolean;
}

export interface WorkerPoolSpec {
  readonly pool: string;
  readonly policy: string;
  readonly cap: string;
  readonly health: string;
}

export const DEMO_ENGINES: readonly DemoEngineItem[] = [
  { name: "TLS & HSTS", time: "1.1s", status: "done" },
  { name: "CSP & Headers", time: "0.8s", status: "done" },
  { name: "Supabase RLS", time: "2.4s", status: "done" },
  { name: "Auth & Cookies", time: "1.9s", status: "done" },
  { name: "CORS & Origins", time: "1.2s", status: "done" },
  { name: "JWT & OAuth", time: "1.5s", status: "done" },
  { name: "SSRF & Redirects", time: "3.1s", status: "done" },
  { name: "API Contracts", time: "Not tested", status: "untested" },
];

export const DEMO_FINDINGS: readonly DemoFinding[] = [
  {
    id: "1",
    ruleId: "DB-RLS-001",
    title: "RLS disabled on public.payment_intents",
    severity: "critical",
    verification: "confirmed",
    asset: "postgres://db.example-checkout.com/public.payment_intents",
    evidence: [
      { text: "SELECT relrowsecurity FROM pg_class" },
      { text: "WHERE relname = 'payment_intents';" },
      { text: "-- relrowsecurity: false", variant: "err" },
      { text: "-- bearer_token: [REDACTED]" },
    ],
    diff: [
      { text: "-- Enforce row-level tenant isolation", variant: "default" },
      { text: "- ALTER TABLE public.payment_intents DISABLE ROW LEVEL SECURITY;", variant: "err" },
      { text: "+ ALTER TABLE public.payment_intents ENABLE ROW LEVEL SECURITY;", variant: "fix" },
      {
        text: "+ CREATE POLICY tenant_iso ON public.payment_intents USING (workspace_id = current_setting('app.workspace_id')::uuid);",
        variant: "fix",
      },
    ],
  },
  {
    id: "2",
    ruleId: "HTTP-CORS-004",
    title: "Permissive wildcard origin with credentials",
    severity: "high",
    verification: "confirmed",
    asset: "https://example-checkout.com/api/v1/checkout",
    evidence: [
      { text: "Origin: https://untrusted.example" },
      { text: "< Access-Control-Allow-Origin: https://untrusted.example", variant: "err" },
      { text: "< Access-Control-Allow-Credentials: true", variant: "err" },
      { text: "Set-Cookie: session=[REDACTED]" },
    ],
    diff: [
      { text: "- allow_origins=['*'], allow_credentials=True", variant: "err" },
      { text: "+ allow_origins=['https://example-app.com'], allow_credentials=True", variant: "fix" },
    ],
  },
  {
    id: "3",
    ruleId: "HTTP-CSP-002",
    title: "Missing frame-ancestors directive on checkout",
    severity: "high",
    verification: "likely",
    asset: "https://example-checkout.com/checkout",
    evidence: [
      { text: "content-security-policy: default-src 'self'", variant: "default" },
      { text: "-- missing: frame-ancestors 'none'", variant: "err" },
    ],
    diff: [
      { text: "- Content-Security-Policy: default-src 'self'", variant: "err" },
      { text: "+ Content-Security-Policy: default-src 'self'; frame-ancestors 'none';", variant: "fix" },
    ],
  },
];

export const DEMO_SNAPSHOT_FINDINGS: readonly DemoSnapshotFinding[] = [
  {
    id: "DB-RLS-001",
    title: "RLS disabled on public.payment_intents",
    severity: "critical",
    verification: "confirmed",
    evidence: [
      { text: "SELECT relrowsecurity FROM pg_class WHERE relname = 'payment_intents';" },
      { text: "-- relrowsecurity: false · token=[REDACTED]", variant: "err" },
    ],
  },
  {
    id: "HTTP-CORS-004",
    title: "Permissive wildcard origin with credentials",
    severity: "high",
    verification: "confirmed",
    evidence: [
      { text: "Access-Control-Allow-Origin: https://untrusted.example", variant: "err" },
      { text: "Access-Control-Allow-Credentials: true" },
    ],
  },
];

export const INITIAL_SCHEDULES: ScheduleItem[] = [
  {
    id: "sch_01",
    name: "Nightly Checkout Deep Audit",
    target: "example-checkout.com",
    mode: "Deep Audit",
    cadence: "Daily 02:00 UTC",
    blackout: "Sun 00:00–04:00 UTC",
    nextRun: "02:00 UTC (in 4h)",
    active: true,
  },
  {
    id: "sch_02",
    name: "Daily Marketing Surface Check",
    target: "example-app.com",
    mode: "Public Standard",
    cadence: "Daily 06:00 UTC",
    blackout: "None",
    nextRun: "06:00 UTC (in 8h)",
    active: true,
  },
];

export const WORKER_POOLS: readonly WorkerPoolSpec[] = [
  { pool: "wa-worker-browser", policy: "Non-root Playwright · Isolated egress pool", cap: "2 per-host", health: "Healthy" },
  { pool: "wa-worker-deep", policy: "Read-only SAST/OSV/RLS · DNS pinned", cap: "2 concurrent", health: "Healthy" },
  { pool: "wa-pdf-renderer", policy: "Isolated WeasyPrint · SHA-256 frozen", cap: "4 slots", health: "Healthy" },
];

export const BILLING_TIERS = [
  { id: "free", name: "Free / Sandbox", monthly: 0, meta: "10 scans/mo · 1 worker · Public Mode" },
  { id: "pro", name: "Pro Workspace", monthly: 14900, meta: "150 scans/mo · 2 workers · Deep Audit" },
  { id: "team", name: "Team & Agency", monthly: 39900, meta: "600 scans/mo · 5 workers · Client Isolation" },
] as const;
