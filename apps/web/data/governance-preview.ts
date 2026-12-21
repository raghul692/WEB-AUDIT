export interface WorkspaceDirectoryEntry {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly role: "owner" | "admin" | "analyst" | "developer" | "viewer";
  readonly plan: "Starter" | "Pro" | "Agency" | "Enterprise";
  readonly status: "active" | "suspended" | "deleting";
  readonly targetCount: number;
  readonly memberCount: number;
  readonly lastActiveUtc: string;
}

export interface NotificationEntry {
  readonly id: string;
  readonly channel: "Email" | "Webhook" | "In-app" | "Slack";
  readonly template: string;
  readonly recipient: string;
  readonly status: "delivered" | "retrying" | "failed";
  readonly timestampUtc: string;
  readonly summary: string;
}

export interface EvidenceAccessLogEntry {
  readonly id: string;
  readonly actorEmail: string;
  readonly role: "owner" | "admin" | "analyst" | "developer" | "viewer";
  readonly action: "VIEW_EVIDENCE" | "DOWNLOAD_PDF" | "COPY_REDACTED" | "EXPORT_CSV" | "SHARE_LINK_CREATED";
  readonly resourceId: string;
  readonly ipMasked: string;
  readonly timestampUtc: string;
}

export interface DeletionStageEntry {
  readonly step: number;
  readonly label: string;
  readonly status: "completed" | "in_progress" | "pending";
  readonly detail: string;
}

export const WORKSPACES_DIRECTORY_PREVIEW: readonly WorkspaceDirectoryEntry[] = [
  {
    id: "ws-primary",
    name: "Example Primary Workspace",
    slug: "example-primary",
    role: "owner",
    plan: "Pro",
    status: "active",
    targetCount: 6,
    memberCount: 5,
    lastActiveUtc: "2026-12-20 14:12 UTC",
  },
  {
    id: "ws-staging",
    name: "Release Staging Lab",
    slug: "release-staging",
    role: "analyst",
    plan: "Starter",
    status: "active",
    targetCount: 3,
    memberCount: 3,
    lastActiveUtc: "2026-12-19 18:40 UTC",
  },
  {
    id: "ws-client-hold",
    name: "Archived Client Audit",
    slug: "archived-client",
    role: "admin",
    plan: "Agency",
    status: "suspended",
    targetCount: 2,
    memberCount: 2,
    lastActiveUtc: "2026-11-28 09:05 UTC",
  },
];

export const NOTIFICATIONS_INBOX_PREVIEW: readonly NotificationEntry[] = [
  {
    id: "ntf-1",
    channel: "In-app",
    template: "scan.completed_with_warnings",
    recipient: "analyst@example.com",
    status: "delivered",
    timestampUtc: "2026-12-20 13:55 UTC",
    summary: "Scan scan-11112222 completed with 73.3% coverage (2 engines skipped).",
  },
  {
    id: "ntf-2",
    channel: "Webhook",
    template: "finding.critical_confirmed",
    recipient: "https://hooks.example.com/security",
    status: "retrying",
    timestampUtc: "2026-12-20 13:56 UTC",
    summary: "Attempt 2 of 4 — upstream returned HTTP 503; exponential backoff active.",
  },
  {
    id: "ntf-3",
    channel: "Email",
    template: "domain.proof_expiring",
    recipient: "owner@example.com",
    status: "delivered",
    timestampUtc: "2026-12-19 08:00 UTC",
    summary: "DNS TXT ownership proof for example.com expires in 7 days.",
  },
  {
    id: "ntf-4",
    channel: "Slack",
    template: "report.pdf_ready",
    recipient: "#security-audits",
    status: "failed",
    timestampUtc: "2026-12-18 16:22 UTC",
    summary: "Webhook token revoked by workspace admin. Reconnect integration.",
  },
];

export const EVIDENCE_ACCESS_LOG_PREVIEW: readonly EvidenceAccessLogEntry[] = [
  {
    id: "evl-101",
    actorEmail: "analyst@example.com",
    role: "analyst",
    action: "VIEW_EVIDENCE",
    resourceId: "evd-csp-001 (scan-11112222)",
    ipMasked: "203.0.113.x",
    timestampUtc: "2026-12-20 14:04 UTC",
  },
  {
    id: "evl-102",
    actorEmail: "owner@example.com",
    role: "owner",
    action: "DOWNLOAD_PDF",
    resourceId: "rpt-frozen-9a21",
    ipMasked: "198.51.100.x",
    timestampUtc: "2026-12-20 12:31 UTC",
  },
  {
    id: "evl-103",
    actorEmail: "developer@example.com",
    role: "developer",
    action: "COPY_REDACTED",
    resourceId: "evd-hdr-004 (finding f-102)",
    ipMasked: "203.0.113.x",
    timestampUtc: "2026-12-19 19:15 UTC",
  },
  {
    id: "evl-104",
    actorEmail: "admin@example.com",
    role: "admin",
    action: "SHARE_LINK_CREATED",
    resourceId: "share-771b (7d expiry)",
    ipMasked: "192.0.2.x",
    timestampUtc: "2026-12-19 10:02 UTC",
  },
];

export const DELETION_STAGES_PREVIEW: readonly DeletionStageEntry[] = [
  { step: 1, label: "Pre-deletion export snapshot", status: "completed", detail: "Final audit archive generated and hashed (expires in 7 days)." },
  { step: 2, label: "Active scan cancellation & token revocation", status: "completed", detail: "Queued scans cancelled, API keys and guest share links revoked." },
  { step: 3, label: "Primary database & evidence purge", status: "in_progress", detail: "Removing targets, findings, and encrypted evidence blobs." },
  { step: 4, label: "Tombstone receipt issued", status: "pending", detail: "Immutable deletion proof recorded without customer payload data." },
];
