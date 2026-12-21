export interface GitRepoOption {
  readonly id: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly sizeMb: number;
  readonly branches: readonly string[];
  readonly latestSha: string;
}

export interface TestIdentityRecord {
  readonly id: string;
  readonly label: string;
  readonly role: "admin" | "analyst" | "developer" | "viewer";
  readonly seededObjectId: string;
  readonly resetPlan: string;
}

export interface DiscoveredDbPermission {
  readonly privilege: string;
  readonly scope: string;
  readonly allowed: boolean;
  readonly note: string;
}

export const GIT_REPOS_PREVIEW: readonly GitRepoOption[] = [
  {
    id: "repo-acme-web",
    fullName: "example-org/storefront-web",
    defaultBranch: "main",
    sizeMb: 142,
    branches: ["main", "staging", "release/v2.4"],
    latestSha: "9f8e7d6c5b4a3210",
  },
  {
    id: "repo-acme-mono",
    fullName: "example-org/platform-monorepo",
    defaultBranch: "main",
    sizeMb: 680,
    branches: ["main", "develop"],
    latestSha: "1a2b3c4d5e6f7890",
  },
];

export const DEFAULT_OPENAPI_SAMPLE = `{
  "openapi": "3.2.1",
  "info": { "title": "Example Storefront API", "version": "1.0.0" },
  "paths": {
    "/api/v1/status": { "get": { "summary": "Public health status" } },
    "/api/v1/orders/{order_id}": { "get": { "summary": "Order lookup (auth required)" } },
    "/api/v1/leads": { "post": { "summary": "Submit public lead" } }
  }
}`;

export const INITIAL_TEST_IDENTITIES_PREVIEW: readonly TestIdentityRecord[] = [
  {
    id: "id-viewer",
    label: "staging-viewer@example.test",
    role: "viewer",
    seededObjectId: "ord_syn_0001_a",
    resetPlan: "Truncate synthetic orders table via nightly staging reset job.",
  },
  {
    id: "id-developer",
    label: "staging-dev@example.test",
    role: "developer",
    seededObjectId: "ord_syn_0002_b",
    resetPlan: "Re-seed fixture IDs before each Deep Audit run.",
  },
];

export const DB_DISCOVERED_PERMISSIONS_PREVIEW: readonly DiscoveredDbPermission[] = [
  { privilege: "CONNECT", scope: "database staging_ro", allowed: true, note: "Required for catalog introspection." },
  { privilege: "USAGE", scope: "schema public", allowed: true, note: "Reads table names and policy definitions only." },
  { privilege: "SELECT", scope: "pg_policies, information_schema.*", allowed: true, note: "Read-only metadata inspection (zero raw rows)." },
  { privilege: "INSERT / UPDATE / DELETE", scope: "all schemas", allowed: false, note: "Blocked by Deep Audit write-privilege safety check." },
  { privilege: "DROP / ALTER / TRUNCATE", scope: "all schemas", allowed: false, note: "Blocked — DDL roles are rejected." },
];
