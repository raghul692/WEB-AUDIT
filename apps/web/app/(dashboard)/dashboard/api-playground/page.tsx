"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import { AlertCircle, KeyRound, Play, RefreshCw } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { CodeWell } from "@/components/ui/code-well";
import { PageHeader } from "@/components/ui/page-header";

interface PlaygroundEndpoint {
  readonly id: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly desc: string;
  readonly sampleBody?: string;
}

const ENDPOINTS: readonly PlaygroundEndpoint[] = [
  { id: "scans", method: "GET", path: "/api/v1/scans?limit=5", desc: "List workspace scan runs" },
  { id: "findings", method: "GET", path: "/api/v1/findings?limit=5", desc: "List findings observations" },
  { id: "projects", method: "GET", path: "/api/v1/projects", desc: "List tenant projects" },
  { id: "targets", method: "GET", path: "/api/v1/targets?limit=5", desc: "List registered targets" },
  { id: "reports", method: "GET", path: "/api/v1/reports?limit=5", desc: "List frozen PDF snapshots" },
  { id: "evidence", method: "GET", path: "/api/v1/evidence?limit=5", desc: "List sanitized evidence artifacts" },
  { id: "schedules", method: "GET", path: "/api/v1/schedules", desc: "List recurring cron schedules" },
  { id: "ci-gates", method: "GET", path: "/api/v1/ci-gates", desc: "List CI/CD release gate policies" },
  {
    id: "ci-evaluate",
    method: "POST",
    path: "/api/v1/ci-gates/evaluate",
    desc: "Evaluate CI Gate against a scan run",
    sampleBody: JSON.stringify(
      { policy_id: "<policy-uuid>", scan_run_id: "<scan-run-uuid>" },
      null,
      2
    ),
  },
  { id: "webhooks", method: "GET", path: "/api/v1/webhooks", desc: "List webhook subscriptions" },
  { id: "audit-logs", method: "GET", path: "/api/v1/audit-logs?limit=5", desc: "List immutable workspace audit events" },
];

function buildSnippets(
  baseUrl: string,
  method: "GET" | "POST",
  path: string,
  body: string
): Record<"curl" | "ts" | "py", string[]> {
  const fullUrl = `${baseUrl}${path}`;
  const compactBody = body.replace(/\s+/g, " ").trim();
  if (method === "POST") {
    return {
      curl: [
        `curl -sS -X POST "${fullUrl}" \\`,
        `  -H "Authorization: Bearer $WA_API_KEY" \\`,
        `  -H "Content-Type: application/json" \\`,
        `  -d '${compactBody || "{}"}'`,
      ],
      ts: [
        `const res = await fetch("${fullUrl}", {`,
        `  method: "POST",`,
        `  headers: {`,
        `    Authorization: \`Bearer \${process.env.WA_API_KEY}\`,`,
        `    "Content-Type": "application/json",`,
        `  },`,
        `  body: JSON.stringify(${compactBody || "{}"}),`,
        `});`,
        `const data = await res.json();`,
      ],
      py: [
        `import httpx, os`,
        `r = httpx.post("${fullUrl}",`,
        `    headers={"Authorization": f"Bearer {os.environ['WA_API_KEY']}"},`,
        `    json=${compactBody || "{}"})`,
        `print(r.json())`,
      ],
    };
  }
  return {
    curl: [
      `curl -sS "${fullUrl}" \\`,
      `  -H "Authorization: Bearer $WA_API_KEY"`,
    ],
    ts: [
      `const res = await fetch("${fullUrl}", {`,
      `  headers: { Authorization: \`Bearer \${process.env.WA_API_KEY}\` },`,
      `});`,
      `const data = await res.json();`,
    ],
    py: [
      `import httpx, os`,
      `r = httpx.get("${fullUrl}",`,
      `    headers={"Authorization": f"Bearer {os.environ['WA_API_KEY']}"})`,
      `print(r.json())`,
    ],
  };
}

export default function RestApiPlaygroundPage() {
  const bodyFieldId = useId();
  const [method, setMethod] = useState<"GET" | "POST">("GET");
  const [selectedPath, setSelectedPath] = useState<string>(ENDPOINTS[0].path);
  const [requestBody, setRequestBody] = useState<string>("");
  const [lang, setLang] = useState<"curl" | "ts" | "py">("curl");
  const [baseUrl, setBaseUrl] = useState<string>(
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
  );
  const [statusLine, setStatusLine] = useState<string>("");
  const [responseOk, setResponseOk] = useState<boolean | null>(null);
  const [responseBody, setResponseBody] = useState<string>(
    "Click Send request to execute a live API request using your active workspace session."
  );
  const [requestError, setRequestError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const envUrl = process.env.NEXT_PUBLIC_API_URL;
    if (envUrl) {
      setBaseUrl(envUrl.replace(/\/+$/, ""));
    } else if (typeof window !== "undefined") {
      setBaseUrl(window.location.origin);
    }
  }, []);

  function handleSelectEndpoint(ep: PlaygroundEndpoint) {
    setMethod(ep.method);
    setSelectedPath(ep.path);
    setRequestBody(ep.sampleBody || "");
    setRequestError("");
  }

  async function runRequest() {
    setBusy(true);
    setRequestError("");
    setResponseOk(null);
    const start = performance.now();
    try {
      const init: RequestInit = { method, skipAuthRedirect: true } as RequestInit;
      if (method === "POST") {
        if (requestBody.trim()) {
          JSON.parse(requestBody);
          init.body = requestBody;
        } else {
          init.body = "{}";
        }
      }
      const res = await apiRequest(selectedPath, init as Parameters<typeof apiRequest>[1]);
      const ms = Math.round(performance.now() - start);
      setResponseOk(res.ok);
      setStatusLine(`${res.status} ${res.statusText} · ${ms}ms`);
      if (!res.ok) {
        setRequestError(`Request returned HTTP ${res.status} ${res.statusText}.`);
      }
      const text = await res.text();
      try {
        setResponseBody(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setResponseBody(text || "(Empty response body)");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Request failed";
      setResponseOk(false);
      setStatusLine("Request Error");
      setRequestError(message);
      setResponseBody(message);
    } finally {
      setBusy(false);
    }
  }

  const snippets = buildSnippets(baseUrl, method, selectedPath, requestBody);
  const snippetLines = snippets[lang];

  return (
    <div className="space-y-6">
      <PageHeader
        title="REST API playground"
        subtitle="Execute live authenticated v1 requests against your workspace and generate ready-to-run SDK snippets."
        badge="OpenAPI v1"
        actions={
          <Link
            href="/dashboard/developer"
            className="h-8 min-h-[44px] sm:min-h-[32px] px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive inline-flex items-center gap-1.5 transition-colors duration-quick"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Manage API keys</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 rounded-outer panel-machined border border-subtle overflow-hidden">
          <div className="px-4 py-3 bg-rail border-b border-subtle flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-primary">Endpoint catalog</span>
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {ENDPOINTS.length} routes
            </span>
          </div>
          <div className="p-2.5 space-y-1 max-h-[540px] overflow-y-auto sidebar-scroll">
            {ENDPOINTS.map((ep) => {
              const active = selectedPath === ep.path && method === ep.method;
              const isPost = ep.method === "POST";
              return (
                <button
                  key={ep.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => handleSelectEndpoint(ep)}
                  className={`w-full min-h-[44px] text-left px-3 py-2 rounded-control border transition-colors duration-quick ${
                    active
                      ? "bg-elevated border-accent-border"
                      : "border-transparent hover:bg-elevated/60"
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span
                      className={`px-1.5 py-0.5 rounded-tag text-[10.5px] font-semibold shrink-0 ${
                        isPost
                          ? "bg-accent-soft text-accent"
                          : "bg-status-verified-bg text-status-verified-fg"
                      }`}
                    >
                      {ep.method}
                    </span>
                    <span className="text-ink-primary truncate">{ep.path}</span>
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">{ep.desc}</div>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-outer panel-machined border border-subtle p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="HTTP method"
                value={method}
                onChange={(e) => setMethod(e.target.value as "GET" | "POST")}
                className="h-9 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-control bg-code border border-strong font-mono text-xs font-semibold text-status-verified-fg focus:outline-none focus:border-focus"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </select>
              <input
                type="text"
                value={selectedPath}
                onChange={(e) => setSelectedPath(e.target.value)}
                aria-label="API endpoint path"
                className="flex-1 min-w-48 h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control bg-code border border-strong font-mono text-xs text-ink-primary focus:outline-none focus:border-focus"
              />
              <Button onClick={runRequest} loading={busy}>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Send request</span>
              </Button>
            </div>

            {method === "POST" && (
              <div className="space-y-1.5 pt-1">
                <label
                  htmlFor={bodyFieldId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Request JSON body
                </label>
                <textarea
                  id={bodyFieldId}
                  rows={4}
                  value={requestBody}
                  onChange={(e) => setRequestBody(e.target.value)}
                  placeholder='{"policy_id": "...", "scan_run_id": "..."}'
                  className="w-full p-3 rounded-control bg-code border border-strong font-mono text-xs text-ink-primary focus:outline-none focus:border-focus"
                />
              </div>
            )}
          </div>

          {requestError && (
            <div
              role="alert"
              className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{requestError}</span>
              </span>
              <Button variant="outline" size="sm" onClick={runRequest}>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-secondary">
              SDK snippet ({baseUrl})
            </span>
            <div
              role="tablist"
              aria-label="Snippet language"
              className="inline-flex p-0.5 rounded-control bg-rail border border-subtle"
            >
              {(["curl", "ts", "py"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  role="tab"
                  aria-selected={lang === l}
                  onClick={() => setLang(l)}
                  className={`min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-[36px] px-2.5 rounded-tag text-xs font-medium uppercase transition-colors duration-quick ${
                    lang === l
                      ? "bg-interactive text-ink-primary"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <CodeWell label="Request Snippet" lines={snippetLines.map((text) => ({ text }))} />

          <CodeWell
            label={
              statusLine
                ? `Live Response · ${statusLine}${responseOk === false ? " (Error)" : ""}`
                : "Response Output"
            }
            lines={responseBody.split("\n").map((text) => ({
              text,
              variant: responseOk === false ? ("err" as const) : ("default" as const),
            }))}
          />
        </div>
      </div>
    </div>
  );
}
