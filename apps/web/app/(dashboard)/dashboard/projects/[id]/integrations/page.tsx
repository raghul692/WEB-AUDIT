"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Database, FileCode2, GitBranch, RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface ProjectDetail {
  id: string;
  name: string;
}

interface TargetRef {
  id: string;
  domain: string;
}

interface IntegrationSourceItem {
  id: string;
  status: string;
  external_account_ref: string;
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
}

interface IntegrationsResponse {
  integrations: IntegrationSourceItem[];
  api_specifications: ApiSpecItem[];
  database_connections: DbConnectionItem[];
}

const BLOCKED_STATUSES = new Set(["revoked", "unlinked", "paused", "disconnected", "disabled"]);

function isBlocked(status?: string): boolean {
  return BLOCKED_STATUSES.has((status || "").toLowerCase());
}

export default function ProjectIntegrationsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [targets, setTargets] = useState<TargetRef[]>([]);
  const [data, setData] = useState<IntegrationsResponse>({
    integrations: [],
    api_specifications: [],
    database_connections: [],
  });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [p, t, integ] = await Promise.all([
        apiJson<ProjectDetail>(`/api/v1/projects/${projectId}`),
        apiJson<unknown>(`/api/v1/targets?project_id=${projectId}`),
        apiJson<Partial<IntegrationsResponse>>("/api/v1/integrations"),
      ]);
      setProject(p);
      setTargets(normalizeList<TargetRef>(t));
      setData({
        integrations: Array.isArray(integ.integrations) ? integ.integrations : [],
        api_specifications: Array.isArray(integ.api_specifications) ? integ.api_specifications : [],
        database_connections: Array.isArray(integ.database_connections)
          ? integ.database_connections
          : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project integrations.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadIntegrations();
  }, [loadIntegrations]);

  const targetIds = new Set(targets.map((t) => t.id));
  const projectSpecs = data.api_specifications.filter(
    (s) => !s.target_id || targetIds.has(s.target_id)
  );
  const projectDbs = data.database_connections.filter(
    (d) => !d.target_id || targetIds.has(d.target_id)
  );

  async function handleTest(item: IntegrationSourceItem) {
    if (isBlocked(item.status)) return;
    setError("");
    setMsg("");
    try {
      await apiJson(`/api/v1/integrations/${item.id}/test`, { method: "POST" });
      setMsg(`Verified read-only connection for ${item.external_account_ref}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connector test failed.");
    }
  }

  const subnav = buildProjectSubnav(projectId, { targets: targets.length });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/dashboard/projects/${projectId}`}
                className="text-xs text-ink-secondary hover:text-ink-primary"
              >
                ← {project?.name || "Project"}
              </Link>
              <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-muted">
                Project-scoped
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
              Project integrations
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Read-only Git repositories, PostgreSQL catalogs, and OpenAPI specifications bound to project targets.
            </p>
          </div>
          <Link
            href="/dashboard/integrations"
            className="h-9 min-h-11 sm:min-h-9 px-3.5 rounded-control bg-action text-action-ink text-sm font-semibold hover:bg-action-hover inline-flex items-center transition-colors duration-quick"
          >
            Manage workspace connectors →
          </Link>
        </div>

        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadIntegrations()}>
            Retry
          </Button>
        </div>
      )}
      {msg && (
        <div
          className="rounded-control bg-status-verified-bg border border-status-verified-border px-4 py-3 text-sm text-status-verified-fg"
          role="status"
        >
          {msg}
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <GitBranch className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Workspace Git SAST</span>
            </div>
            <div className="divide-y divide-subtle">
              {data.integrations.map((item) => {
                const blocked = isBlocked(item.status);
                return (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-ink-primary truncate">
                        {item.external_account_ref}
                      </div>
                      <div
                        className={`mt-0.5 ${
                          blocked ? "text-status-medium-fg" : "text-status-verified-fg"
                        }`}
                      >
                        {item.status} · read-only repository scope
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={blocked}
                      aria-disabled={blocked}
                      aria-label={`Test connection for ${item.external_account_ref}`}
                      onClick={() => void handleTest(item)}
                      title={blocked ? `Test disabled (${item.status})` : "Test connection"}
                      className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-8 sm:min-h-8 rounded-control text-ink-secondary enabled:hover:text-ink-primary enabled:hover:bg-interactive disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-quick shrink-0"
                    >
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
              {data.integrations.length === 0 && (
                <div className="py-4 text-xs text-ink-muted">No Git connectors linked.</div>
              )}
            </div>
          </section>

          <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Database className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Target DB Catalogs</span>
            </div>
            <div className="divide-y divide-subtle">
              {projectDbs.map((db) => (
                <div key={db.id} className="py-2.5 text-xs">
                  <div className="font-mono text-ink-primary">{db.host}</div>
                  <div className="text-ink-secondary mt-0.5">
                    <span className="font-mono">{db.database_name}</span> · {db.engine_type} · read-only
                  </div>
                </div>
              ))}
              {projectDbs.length === 0 && (
                <div className="py-4 text-xs text-ink-muted">
                  No read-only DB catalogs attached to this project&apos;s targets.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <FileCode2 className="w-4 h-4 text-accent" aria-hidden="true" />
              <span>Target OpenAPI Specs</span>
            </div>
            <div className="divide-y divide-subtle">
              {projectSpecs.map((spec) => (
                <div key={spec.id} className="py-2.5 text-xs">
                  <div className="font-mono text-ink-primary">{spec.id.slice(0, 12)}…</div>
                  <div className="text-status-verified-fg mt-0.5">
                    Contract linked · v{spec.spec_version || spec.version || "3.1"}
                  </div>
                </div>
              ))}
              {projectSpecs.length === 0 && (
                <div className="py-4 text-xs text-ink-muted">
                  No OpenAPI contracts linked to this project&apos;s targets.
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
