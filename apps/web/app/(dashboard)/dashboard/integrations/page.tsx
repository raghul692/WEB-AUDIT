"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Database, FileCode2, GitBranch, Plus, RefreshCw, Trash2 } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { useAuthUser } from "@/components/auth-user-context";
import { normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface IntegrationSourceItem {
  id: string;
  provider?: string;
  status: string;
  external_account_ref: string;
  scopes?: string[];
}

interface ApiSpecItem {
  id: string;
  target_id?: string;
  spec_version?: string;
  version?: string;
}

interface DbConnectionItem {
  id: string;
  target_id?: string;
  engine_type: string;
  host: string;
  database_name: string;
  status?: string;
}

interface IntegrationsResponse {
  integrations: IntegrationSourceItem[];
  api_specifications: ApiSpecItem[];
  database_connections: DbConnectionItem[];
}

interface TargetRef {
  id: string;
  domain: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeList<T>(value: unknown): T[] {
  if (value === undefined || value === null) return [];
  return normalizeList<T>(value);
}

function parseIntegrationsPayload(payload: unknown): IntegrationsResponse {
  if (!isRecord(payload)) {
    return {
      integrations: normalizeList<IntegrationSourceItem>(payload),
      api_specifications: [],
      database_connections: [],
    };
  }
  const hasListEnvelope = Array.isArray(payload.items) || Array.isArray(payload.data);
  const integrations =
    payload.integrations !== undefined
      ? safeList<IntegrationSourceItem>(payload.integrations)
      : hasListEnvelope
      ? normalizeList<IntegrationSourceItem>(payload)
      : [];

  return {
    integrations,
    api_specifications: safeList<ApiSpecItem>(payload.api_specifications),
    database_connections: safeList<DbConnectionItem>(payload.database_connections),
  };
}

function isIntegrationBlocked(status?: string): boolean {
  return ["revoked", "unlinked", "paused", "disconnected", "disabled"].includes(
    (status || "").toLowerCase()
  );
}

export default function DashboardIntegrationsPage() {
  const { user, isProvided } = useAuthUser();
  const [data, setData] = useState<IntegrationsResponse>({
    integrations: [],
    api_specifications: [],
    database_connections: [],
  });
  const [targets, setTargets] = useState<TargetRef[]>([]);
  const [scanDeepEnabled, setScanDeepEnabled] = useState(false);
  const [tab, setTab] = useState<"all" | "git" | "db" | "openapi">("all");
  const [connectModal, setConnectModal] = useState<"git" | "db" | "openapi" | null>(null);

  const [ghAccount, setGhAccount] = useState("");
  const [selectedTarget, setSelectedTarget] = useState("");
  const [openApiText, setOpenApiText] = useState(
    '{"openapi":"3.1.0","paths":{"/api/health":{"get":{}}}}'
  );
  const [dbHost, setDbHost] = useState("");
  const [dbName, setDbName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [integRaw, tgtsRaw, meRes] = await Promise.all([
        apiJson<unknown>("/api/v1/integrations"),
        apiJson<unknown>("/api/v1/targets"),
        isProvided
          ? Promise.resolve({ scan_deep_enabled: Boolean(user?.scan_deep_enabled) })
          : apiJson<{ scan_deep_enabled?: boolean }>("/api/v1/auth/me").catch(() => ({ scan_deep_enabled: false })),
      ]);
      setData(parseIntegrationsPayload(integRaw));
      setScanDeepEnabled(Boolean(meRes?.scan_deep_enabled));
      const list = normalizeList<TargetRef>(tgtsRaw);
      setTargets(list);
      if (list.length && !selectedTarget) setSelectedTarget(list[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load integrations");
    } finally {
      setLoading(false);
    }
  }, [isProvided, selectedTarget, user?.scan_deep_enabled]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConnectGithub(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiJson("/api/v1/integrations/github/connect", {
        method: "POST",
        body: JSON.stringify({ external_account_ref: ghAccount, scopes: ["repo:read"] }),
      });
      setGhAccount("");
      setConnectModal(null);
      setMsg("GitHub read-only integration saved.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "GitHub connect failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadOpenApi(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTarget) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const parsed = JSON.parse(openApiText);
      await apiJson(`/api/v1/targets/${selectedTarget}/api-specifications`, {
        method: "POST",
        body: JSON.stringify(parsed),
      });
      setConnectModal(null);
      setMsg("OpenAPI contract attached for deep API checks.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid OpenAPI JSON");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDb(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTarget) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/targets/${selectedTarget}/database-connections`, {
        method: "POST",
        body: JSON.stringify({
          engine_type: "postgresql",
          host: dbHost,
          port: 5432,
          database_name: dbName,
          allowed_schemas: ["public"],
        }),
      });
      setDbHost("");
      setDbName("");
      setConnectModal(null);
      setMsg("Read-only database connector saved with opaque KMS secret reference.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Database connector failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleTestIntegration(item: IntegrationSourceItem) {
    if (isIntegrationBlocked(item.status)) {
      setError(`Cannot test ${item.status} integration. Reconnect first.`);
      return;
    }
    setError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/integrations/${item.id}/test`, { method: "POST" });
      setMsg("Connector health check verified (read-only scope confirmed).");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connector test failed");
    }
  }

  async function handleDeleteIntegration(id: string) {
    setError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/integrations/${id}`, { method: "DELETE" });
      setMsg("Connector disconnected and KMS secret reference purged.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Disconnect failed");
    }
  }

  const totalSources =
    data.integrations.length + data.database_connections.length + data.api_specifications.length;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            Integrations
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Least-privilege source, database catalog, and OpenAPI connectors for deep-mode audits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/trust/security"
            className="min-h-11 sm:min-h-9 px-3 rounded-md border border-strong text-sm font-medium text-ink-primary hover:bg-interactive inline-flex items-center transition-colors duration-quick"
          >
            Security &amp; KMS policy
          </Link>
          <Button onClick={() => setConnectModal("git")} disabled={!scanDeepEnabled}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Connect source</span>
          </Button>
        </div>
      </section>

      {!scanDeepEnabled && (
        <div
          role="status"
          className="rounded-md bg-sheet border border-subtle border-l-2 border-l-status-medium-fg px-4 py-3 text-sm text-ink-secondary"
        >
          Deep Audit connectors are currently disabled on this server (<span className="font-mono text-xs text-ink-primary">SCAN_DEEP_ENABLED=false</span>). Public bounded audits run without repository or database credentials.
        </div>
      )}

      <section className="border-y border-subtle py-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:pr-4 sm:border-r border-subtle">
          <div className="section-label">Active sources</div>
          <div className="text-xl font-semibold text-ink-primary mt-1 tabular-nums">
            {totalSources}
          </div>
        </div>
        <div className="sm:pr-4 sm:border-r border-subtle">
          <div className="section-label">Write privileges</div>
          <div className="text-xl font-semibold text-status-verified-fg mt-1 tabular-nums">
            0 (Read-Only)
          </div>
        </div>
        <div>
          <div className="section-label">Secret custody</div>
          <div className="text-xl font-semibold text-ink-primary mt-1">KMS Opaque Ref</div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={loadAll}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {msg && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {msg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Integration category filter"
          className="inline-flex p-0.5 rounded-md bg-rail border border-subtle overflow-x-auto max-w-full"
        >
          {(
            [
              { id: "all", label: `All (${totalSources})` },
              { id: "git", label: `Git SAST (${data.integrations.length})` },
              { id: "db", label: `DB Catalog (${data.database_connections.length})` },
              { id: "openapi", label: `OpenAPI (${data.api_specifications.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-11 sm:min-h-8 min-w-6 px-3 rounded text-xs whitespace-nowrap tabular-nums transition-colors duration-quick ${
                tab === t.id
                  ? "bg-interactive text-ink-primary font-medium"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setConnectModal("db")}>
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            Add DB Catalog
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConnectModal("openapi")}>
            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
            Link OpenAPI
          </Button>
        </div>
      </div>

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {(tab === "all" || tab === "git") && (
            <div className="rounded-lg bg-sheet border border-subtle p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink-primary">
                <GitBranch className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Git Repositories</span>
              </div>
              <div className="divide-y divide-subtle">
                {data.integrations.map((item) => {
                  const blocked = isIntegrationBlocked(item.status);
                  return (
                    <div
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-ink-primary truncate">
                          {item.external_account_ref}
                        </div>
                        <div
                          className={`text-xs mt-0.5 ${
                            blocked ? "text-status-medium-fg" : "text-status-verified-fg"
                          }`}
                        >
                          {item.status} · read-only
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={blocked}
                          aria-disabled={blocked}
                          onClick={() => handleTestIntegration(item)}
                          aria-label={`Test connector ${item.external_account_ref}`}
                          title={
                            blocked
                              ? `Test disabled while status is ${item.status}`
                              : "Test connector"
                          }
                          className="min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded text-ink-secondary enabled:hover:text-ink-primary enabled:hover:bg-interactive disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors duration-quick"
                        >
                          <RefreshCw className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteIntegration(item.id)}
                          aria-label={`Disconnect ${item.external_account_ref}`}
                          title="Disconnect & purge"
                          className="min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 rounded text-ink-secondary hover:text-status-critical-fg hover:bg-interactive inline-flex items-center justify-center transition-colors duration-quick"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {data.integrations.length === 0 && (
                  <div className="py-4 text-sm text-ink-muted">No Git connectors linked.</div>
                )}
              </div>
            </div>
          )}

          {(tab === "all" || tab === "db") && (
            <div className="rounded-lg bg-sheet border border-subtle p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink-primary">
                <Database className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>PostgreSQL RLS Catalogs</span>
              </div>
              <div className="divide-y divide-subtle">
                {data.database_connections.map((db) => (
                  <div key={db.id} className="py-2.5 text-sm">
                    <div className="font-mono text-xs text-ink-primary">{db.host}</div>
                    <div className="text-xs text-ink-secondary mt-0.5">
                      {db.database_name} · {db.engine_type} · read-only
                    </div>
                  </div>
                ))}
                {data.database_connections.length === 0 && (
                  <div className="py-4 text-sm text-ink-muted">
                    No read-only DB catalogs linked.
                  </div>
                )}
              </div>
            </div>
          )}

          {(tab === "all" || tab === "openapi") && (
            <div className="rounded-lg bg-sheet border border-subtle p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-ink-primary">
                <FileCode2 className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>OpenAPI Specifications</span>
              </div>
              <div className="divide-y divide-subtle">
                {data.api_specifications.map((spec) => (
                  <div key={spec.id} className="py-2.5 text-sm">
                    <div className="font-mono text-xs text-ink-primary">
                      {spec.id.slice(0, 12)}…
                    </div>
                    <div className="text-xs text-status-verified-fg mt-0.5 tabular-nums">
                      Contract linked · {spec.spec_version || spec.version || "3.1"}
                    </div>
                  </div>
                ))}
                {data.api_specifications.length === 0 && (
                  <div className="py-4 text-sm text-ink-muted">
                    No OpenAPI contracts attached.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={connectModal !== null}
        onClose={() => setConnectModal(null)}
        title={
          connectModal === "git"
            ? "Connect read-only Git repository"
            : connectModal === "db"
            ? "Connect PostgreSQL RLS catalog"
            : "Attach OpenAPI specification"
        }
        description="Credentials are stored as opaque KMS references with zero write privileges."
      >
        {connectModal === "git" && (
          <form onSubmit={handleConnectGithub} className="space-y-4">
            <Input
              label="Repository reference"
              required
              placeholder="your-org/checkout"
              value={ghAccount}
              onChange={(e) => setGhAccount(e.target.value)}
              className="font-mono"
            />
            <Button type="submit" loading={busy} className="w-full">
              Save GitHub Connector
            </Button>
          </form>
        )}

        {connectModal === "db" && (
          targets.length === 0 ? (
            <div className="space-y-3 text-sm text-ink-secondary">
              <p>Register at least one project target before attaching a read-only database catalog.</p>
              <Link
                href="/dashboard/targets"
                className="h-9 px-3.5 rounded-control bg-action text-action-ink text-xs font-semibold inline-flex items-center hover:bg-action-hover"
              >
                Open Targets →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleAddDb} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="db-target-select" className="block text-sm font-medium text-ink-secondary">
                  Target
                </label>
                <select
                  id="db-target-select"
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong text-sm font-mono text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                >
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.domain}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Read-only replica host"
                required
                placeholder="ro-db.yourcompany.com"
                value={dbHost}
                onChange={(e) => setDbHost(e.target.value)}
                className="font-mono"
              />
              <Input
                label="Database name"
                required
                placeholder="checkout_prod"
                value={dbName}
                onChange={(e) => setDbName(e.target.value)}
                className="font-mono"
              />
              <Button type="submit" loading={busy} className="w-full">
                Save DB Connector
              </Button>
            </form>
          )
        )}

        {connectModal === "openapi" && (
          targets.length === 0 ? (
            <div className="space-y-3 text-sm text-ink-secondary">
              <p>Register at least one project target before attaching an OpenAPI specification.</p>
              <Link
                href="/dashboard/targets"
                className="h-9 px-3.5 rounded-control bg-action text-action-ink text-xs font-semibold inline-flex items-center hover:bg-action-hover"
              >
                Open Targets →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleUploadOpenApi} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="openapi-target-select" className="block text-sm font-medium text-ink-secondary">
                  Target
                </label>
                <select
                  id="openapi-target-select"
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong text-sm font-mono text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                >
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.domain}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="openapi-json-input" className="block text-sm font-medium text-ink-secondary">
                  OpenAPI JSON
                </label>
                <textarea
                  id="openapi-json-input"
                  rows={5}
                  value={openApiText}
                  onChange={(e) => setOpenApiText(e.target.value)}
                  className="w-full p-3 rounded-md bg-code border border-strong font-mono text-xs text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                />
              </div>
              <Button type="submit" loading={busy} className="w-full">
                Attach OpenAPI Spec
              </Button>
            </form>
          )
        )}
      </Modal>
    </div>
  );
}
