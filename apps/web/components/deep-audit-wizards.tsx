"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Database, FileCode, GitBranch, KeyRound, ShieldAlert, Upload, XCircle } from "lucide-react";
import {
  DB_DISCOVERED_PERMISSIONS_PREVIEW,
  DEFAULT_OPENAPI_SAMPLE,
  GIT_REPOS_PREVIEW,
  INITIAL_TEST_IDENTITIES_PREVIEW,
  type TestIdentityRecord,
} from "@/data/deep-audit-preview";
import { PreviewBanner } from "@/components/preview-banner";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type WizardTab = "git" | "openapi" | "identities" | "database" | "cloud";

const WIZARD_TABS = [
  { value: "git" as const, label: "Git Source" },
  { value: "openapi" as const, label: "OpenAPI 3.2.1" },
  { value: "identities" as const, label: "Test Identities" },
  { value: "database" as const, label: "DB Read-Only" },
  { value: "cloud" as const, label: "Cloud / IaC" },
];

function validateOpenApiSnippet(raw: string): {
  ok: boolean;
  version?: string;
  endpoints: Array<{ method: string; path: string }>;
  error?: string;
} {
  if (!raw.trim()) return { ok: false, endpoints: [], error: "Paste or upload an OpenAPI JSON document." };
  try {
    const parsed = JSON.parse(raw) as { openapi?: string; paths?: Record<string, Record<string, unknown>> };
    const version = String(parsed.openapi || "");
    if (!version.startsWith("3.")) {
      return { ok: false, endpoints: [], error: "Expected OpenAPI 3.x (3.2.1 recommended)." };
    }
    const endpoints: Array<{ method: string; path: string }> = [];
    const paths = parsed.paths && typeof parsed.paths === "object" ? parsed.paths : {};
    for (const [pathKey, methodsObj] of Object.entries(paths)) {
      if (!methodsObj || typeof methodsObj !== "object") continue;
      for (const m of Object.keys(methodsObj)) {
        if (["get", "post", "put", "patch", "delete"].includes(m.toLowerCase())) {
          endpoints.push({ method: m.toUpperCase(), path: pathKey });
        }
      }
    }
    return { ok: true, version, endpoints };
  } catch {
    return { ok: false, endpoints: [], error: "Invalid JSON syntax. Verify brackets, quotes, and commas." };
  }
}

export function DeepAuditWizards() {
  const [tab, setTab] = useState<WizardTab>("git");

  // 1. Git Source picker
  const [gitConnected, setGitConnected] = useState(false);
  const [selectedRepoId, setSelectedRepoId] = useState(GIT_REPOS_PREVIEW[0].id);
  const [selectedBranch, setSelectedBranch] = useState(GIT_REPOS_PREVIEW[0].defaultBranch);
  const [commitSha, setCommitSha] = useState(GIT_REPOS_PREVIEW[0].latestSha);
  const selectedRepo = GIT_REPOS_PREVIEW.find((r) => r.id === selectedRepoId) || GIT_REPOS_PREVIEW[0];

  // 2. OpenAPI 3.2.1
  const [openApiText, setOpenApiText] = useState(DEFAULT_OPENAPI_SAMPLE);
  const openApiCheck = useMemo(() => validateOpenApiSnippet(openApiText), [openApiText]);

  // 3. Test identities
  const [identities, setIdentities] = useState<readonly TestIdentityRecord[]>(INITIAL_TEST_IDENTITIES_PREVIEW);
  const [newLabel, setNewLabel] = useState("");
  const [newObjectId, setNewObjectId] = useState("");
  const [newResetPlan, setNewResetPlan] = useState("");
  const [identityError, setIdentityError] = useState("");

  // 4. DB Read-Only Connector
  const [dbHost, setDbHost] = useState("staging-ro.db.example.internal");
  const [dbRole, setDbRole] = useState("audit_metadata_ro");
  const [dbChecked, setDbChecked] = useState(false);
  const [dbWriteBlocked, setDbWriteBlocked] = useState(false);

  // 5. Cloud / IaC Export
  const [iacFileName, setIacFileName] = useState("");
  const [iacFormat, setIacFormat] = useState("Trivy JSON");

  function handleAddIdentity(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim() || !newObjectId.trim() || !newResetPlan.trim()) {
      setIdentityError("Identity label, synthetic object ID, and staging reset plan are required.");
      return;
    }
    setIdentityError("");
    setIdentities((prev) => [
      ...prev,
      {
        id: `id-${Date.now()}`,
        label: newLabel.trim(),
        role: "viewer",
        seededObjectId: newObjectId.trim(),
        resetPlan: newResetPlan.trim(),
      },
    ]);
    setNewLabel("");
    setNewObjectId("");
    setNewResetPlan("");
  }

  function handleIacUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) setIacFileName(`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
  }

  function handleOpenApiFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setOpenApiText(reader.result);
    };
    reader.readAsText(file);
  }

  return (
    <section className="rounded-inner bg-sheet border border-subtle p-5 space-y-4">
      <div className="space-y-1">
        <div className="section-label">Deep Audit Setup Wizards</div>
        <h2 className="text-base font-semibold text-ink-primary">
          Authorized source, API contract, identity, DB metadata &amp; IaC connectors
        </h2>
      </div>

      <PreviewBanner />

      <Tabs
        ariaLabel="Deep audit setup connectors"
        idPrefix="deep-wizard"
        hasPanels
        options={WIZARD_TABS}
        value={tab}
        onChange={setTab}
        variant="underline"
      />

      {tab === "git" && (
        <div id="deep-wizard-panel-git" role="tabpanel" aria-labelledby="deep-wizard-tab-git" className="space-y-4 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-control bg-elevated border border-subtle">
            <div className="flex items-center gap-2.5 text-sm">
              <GitBranch className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
              <span className="text-ink-primary font-medium">
                {gitConnected ? "Preview GitHub OAuth linked (read-only scope)" : "Connect Git repository (read-only)"}
              </span>
            </div>
            <Button type="button" size="sm" variant={gitConnected ? "outline" : "default"} onClick={() => setGitConnected((v) => !v)}>
              {gitConnected ? "Disconnect preview" : "Connect Git OAuth (Preview)"}
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="deep-git-repo" className="block text-xs font-medium text-ink-secondary">Repository</label>
              <select
                id="deep-git-repo"
                value={selectedRepoId}
                onChange={(e) => {
                  const next = GIT_REPOS_PREVIEW.find((r) => r.id === e.target.value) || GIT_REPOS_PREVIEW[0];
                  setSelectedRepoId(next.id);
                  setSelectedBranch(next.defaultBranch);
                  setCommitSha(next.latestSha);
                }}
                className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary font-mono"
              >
                {GIT_REPOS_PREVIEW.map((r) => (
                  <option key={r.id} value={r.id}>{r.fullName} ({r.sizeMb} MB)</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="deep-git-branch" className="block text-xs font-medium text-ink-secondary">Branch</label>
              <select
                id="deep-git-branch"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary font-mono"
              >
                {selectedRepo.branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <Input
              label="Pinned commit SHA"
              value={commitSha}
              onChange={(e) => setCommitSha(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {selectedRepo.sizeMb > 500 && (
            <div className="rounded-control bg-status-medium-bg border border-status-medium-border px-3.5 py-2.5 text-xs text-status-medium-fg flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Large repository budget warning ({selectedRepo.sizeMb} MB). Partial-depth scanning may apply if total AST budget is exceeded.
              </span>
            </div>
          )}
          <p className="text-xs text-ink-muted">
            Safety guarantee: Git submodules are skipped and zero build scripts, install hooks, or untrusted code are executed.
          </p>
        </div>
      )}

      {tab === "openapi" && (
        <div id="deep-wizard-panel-openapi" role="tabpanel" aria-labelledby="deep-wizard-tab-openapi" className="space-y-4 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="openapi-upload" className="inline-flex items-center gap-2 min-h-[36px] px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload OpenAPI JSON</span>
              <input id="openapi-upload" type="file" accept=".json,application/json" onChange={handleOpenApiFile} className="sr-only" />
            </label>
            <span className={`text-xs font-medium ${openApiCheck.ok ? "text-status-verified-fg" : "text-status-critical-fg"}`}>
              {openApiCheck.ok
                ? `Valid OpenAPI ${openApiCheck.version} · ${openApiCheck.endpoints.length} endpoint(s)`
                : openApiCheck.error}
            </span>
          </div>

          <textarea
            aria-label="OpenAPI 3.2.1 specification JSON"
            value={openApiText}
            onChange={(e) => setOpenApiText(e.target.value)}
            rows={6}
            className="w-full rounded-control bg-code border border-strong p-3 text-xs font-mono text-ink-primary focus:border-focus"
          />

          {openApiCheck.ok && openApiCheck.endpoints.length > 0 && (
            <div className="rounded-control border border-subtle overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-elevated border-b border-subtle text-ink-muted">
                  <tr>
                    <th className="py-2 px-3 font-medium">Method</th>
                    <th className="py-2 px-3 font-medium">Documented Endpoint</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle font-mono">
                  {openApiCheck.endpoints.map((ep, idx) => (
                    <tr key={`${ep.method}-${ep.path}-${idx}`}>
                      <td className="py-2 px-3 text-accent">{ep.method}</td>
                      <td className="py-2 px-3 text-ink-primary">{ep.path}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "identities" && (
        <div id="deep-wizard-panel-identities" role="tabpanel" aria-labelledby="deep-wizard-tab-identities" className="space-y-4 pt-1">
          <div className="space-y-2">
            {identities.map((rec) => (
              <div key={rec.id} className="rounded-control bg-elevated border border-subtle p-3 flex flex-wrap items-start justify-between gap-2 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                    <span className="font-mono text-ink-primary font-medium">{rec.label}</span>
                    <span className="px-1.5 py-0.5 rounded-tag bg-interactive border border-subtle text-ink-secondary uppercase">{rec.role}</span>
                  </div>
                  <p className="text-ink-muted">
                    Seeded ID: <span className="font-mono text-ink-secondary">{rec.seededObjectId}</span> · Reset: {rec.resetPlan}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Input label="Test identity label" placeholder="qa-user@example.test" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
            <Input label="Seeded synthetic object ID" placeholder="ord_syn_0003" value={newObjectId} onChange={(e) => setNewObjectId(e.target.value)} className="font-mono" />
            <Input label="Staging reset plan" placeholder="Nightly truncate & reseed" value={newResetPlan} onChange={(e) => setNewResetPlan(e.target.value)} />
          </div>
          {identityError && <p className="text-xs text-status-critical-fg" role="alert">{identityError}</p>}
          <Button type="button" size="sm" variant="outline" onClick={handleAddIdentity}>
            Add synthetic identity (session preview)
          </Button>
          <p className="text-xs text-ink-muted">
            Never enter real production passwords or live customer IDs. Passwords/secrets are managed exclusively via server-side encrypted vaults once connected.
          </p>
        </div>
      )}

      {tab === "database" && (
        <div id="deep-wizard-panel-database" role="tabpanel" aria-labelledby="deep-wizard-tab-database" className="space-y-4 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Read-only metadata host" value={dbHost} onChange={(e) => setDbHost(e.target.value)} className="font-mono text-xs" />
            <Input label="Database role name" value={dbRole} onChange={(e) => setDbRole(e.target.value)} className="font-mono text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={() => { setDbChecked(true); setDbWriteBlocked(dbRole.toLowerCase().includes("admin") || dbRole.toLowerCase().includes("write")); }}>
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              Inspect discovered permissions (Preview)
            </Button>
            <span className="text-xs text-ink-muted">Zero raw customer row export guarantee.</span>
          </div>

          {dbChecked && dbWriteBlocked && (
            <div role="alert" className="rounded-control bg-status-critical-bg border border-status-critical-border px-3.5 py-2.5 text-xs text-status-critical-fg">
              Blocked: role name suggests write or admin privileges. Supply a dedicated read-only metadata role before connecting.
            </div>
          )}

          {dbChecked && !dbWriteBlocked && (
            <div className="rounded-control border border-subtle overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-elevated border-b border-subtle text-ink-muted">
                  <tr>
                    <th className="py-2 px-3 font-medium">Privilege</th>
                    <th className="py-2 px-3 font-medium">Scope</th>
                    <th className="py-2 px-3 font-medium">Policy</th>
                    <th className="py-2 px-3 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {DB_DISCOVERED_PERMISSIONS_PREVIEW.map((p) => (
                    <tr key={p.privilege}>
                      <td className="py-2 px-3 font-mono text-ink-primary">{p.privilege}</td>
                      <td className="py-2 px-3 font-mono text-ink-secondary">{p.scope}</td>
                      <td className="py-2 px-3">
                        {p.allowed ? (
                          <span className="inline-flex items-center gap-1 text-status-verified-fg font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Allowed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-status-critical-fg font-medium">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Blocked
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-ink-muted">{p.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "cloud" && (
        <div id="deep-wizard-panel-cloud" role="tabpanel" aria-labelledby="deep-wizard-tab-cloud" className="space-y-4 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <label htmlFor="iac-format" className="block text-xs font-medium text-ink-secondary">Export format</label>
              <select
                id="iac-format"
                value={iacFormat}
                onChange={(e) => setIacFormat(e.target.value)}
                className="w-full h-9 min-h-11 sm:min-h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary"
              >
                <option value="Trivy JSON">Trivy JSON (container/IaC scan)</option>
                <option value="Terraform Plan JSON">Terraform Plan JSON (sanitized)</option>
                <option value="AWS Config Export">Cloud Config Read-Only Export</option>
              </select>
            </div>
            <label htmlFor="iac-upload" className="inline-flex items-center justify-center gap-2 h-9 min-h-11 sm:min-h-9 px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive cursor-pointer">
              <FileCode className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Select {iacFormat} file</span>
              <input id="iac-upload" type="file" accept=".json,.yaml,.yml,.txt" onChange={handleIacUpload} className="sr-only" />
            </label>
          </div>
          {iacFileName ? (
            <p className="text-xs text-status-verified-fg">
              Staged for preview: <span className="font-mono">{iacFileName}</span> ({iacFormat}). No file leaves your browser in preview mode.
            </p>
          ) : (
            <p className="text-xs text-ink-muted">
              Upload sanitized IaC/Trivy exports only. Strip cloud access keys and private certificates before staging.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
