"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, Play, RefreshCw } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { CodeWell } from "@/components/ui/code-well";

const ENDPOINTS = [
  { id: "scans", method: "GET", path: "/api/v1/scans?limit=5", desc: "List workspace scan runs" },
  { id: "findings", method: "GET", path: "/api/v1/findings?limit=5", desc: "List findings observations" },
  { id: "projects", method: "GET", path: "/api/v1/projects", desc: "List tenant projects" },
  { id: "targets", method: "GET", path: "/api/v1/targets?limit=5", desc: "List registered targets" },
  { id: "reports", method: "GET", path: "/api/v1/reports?limit=5", desc: "List frozen PDF snapshots" },
] as const;

export default function RestApiPlaygroundPage() {
  const [selectedPath, setSelectedPath] = useState<string>(ENDPOINTS[0].path);
  const [lang, setLang] = useState<"curl" | "ts" | "py">("curl");
  const [statusLine, setStatusLine] = useState<string>("");
  const [responseBody, setResponseBody] = useState<string>(
    "Click Send request to execute a live GET request using your active session."
  );
  const [requestError, setRequestError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  async function runRequest() {
    setBusy(true);
    setRequestError("");
    const start = performance.now();
    try {
      const res = await apiRequest(selectedPath, { method: "GET", skipAuthRedirect: true });
      const ms = Math.round(performance.now() - start);
      setStatusLine(`${res.status} ${res.statusText} · ${ms}ms`);
      if (!res.ok) {
        setRequestError(`Request returned HTTP ${res.status} ${res.statusText}.`);
      }
      const text = await res.text();
      try {
        setResponseBody(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setResponseBody(text);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Request failed";
      setStatusLine("Network Error");
      setRequestError(message);
      setResponseBody(message);
    } finally {
      setBusy(false);
    }
  }

  const snippetLines =
    lang === "curl"
      ? [
          `curl -sS "https://api.website-audit.dev${selectedPath}" \\`,
          `  -H "Authorization: Bearer $WA_API_KEY"`,
        ]
      : lang === "ts"
      ? [
          `const res = await fetch("https://api.website-audit.dev${selectedPath}", {`,
          `  headers: { Authorization: \`Bearer \${process.env.WA_API_KEY}\` },`,
          `});`,
          `const data = await res.json();`,
        ]
      : [
          `import httpx, os`,
          `r = httpx.get("https://api.website-audit.dev${selectedPath}",`,
          `    headers={"Authorization": f"Bearer {os.environ['WA_API_KEY']}"})`,
          `print(r.json())`,
        ];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            REST API playground
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Interactive v1 request runner, SDK snippets, and RFC 7807 error references.
          </p>
        </div>
        <Link
          href="/dashboard/developer"
          className="min-h-11 sm:min-h-8 inline-flex items-center text-sm text-accent hover:underline"
        >
          ← Manage API keys
        </Link>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 rounded-lg bg-sheet border border-subtle p-4 space-y-2">
          <div className="section-label pb-2 border-b border-subtle">Endpoint catalog</div>
          {ENDPOINTS.map((ep) => {
            const active = selectedPath === ep.path;
            return (
              <button
                key={ep.id}
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => setSelectedPath(ep.path)}
                className={`w-full min-h-11 text-left p-2.5 rounded-md transition-colors duration-quick ${
                  active ? "bg-interactive" : "hover:bg-elevated"
                }`}
              >
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="text-status-verified-fg font-semibold">{ep.method}</span>
                  <span className="text-ink-primary truncate">{ep.path}</span>
                </div>
                <div className="text-xs text-ink-muted mt-0.5">{ep.desc}</div>
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-lg bg-sheet border border-subtle p-4 flex flex-wrap items-center gap-2.5">
            <span className="px-2.5 py-1 rounded bg-status-verified-bg border border-status-verified-border font-mono text-xs font-semibold text-status-verified-fg">
              GET
            </span>
            <input
              type="text"
              value={selectedPath}
              onChange={(e) => setSelectedPath(e.target.value)}
              aria-label="API endpoint path"
              className="flex-1 min-w-48 h-9 min-h-11 sm:min-h-9 px-3 rounded-md bg-code border border-strong font-mono text-xs text-ink-primary focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            />
            <Button onClick={runRequest} loading={busy}>
              <Play className="w-4 h-4" aria-hidden="true" />
              Send request
            </Button>
          </div>

          {requestError && (
            <div
              role="alert"
              className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{requestError}</span>
              </span>
              <Button variant="outline" size="sm" onClick={runRequest}>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="section-label">SDK Snippet</span>
            <div
              role="tablist"
              aria-label="Snippet language"
              className="inline-flex p-0.5 rounded-md bg-rail border border-subtle"
            >
              {(["curl", "ts", "py"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  role="tab"
                  aria-selected={lang === l}
                  onClick={() => setLang(l)}
                  className={`min-h-11 sm:min-h-8 min-w-11 sm:min-w-8 px-2.5 rounded text-xs font-medium uppercase transition-colors duration-quick ${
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
            label={statusLine ? `Live Response · ${statusLine}` : "Response Output"}
            lines={responseBody.split("\n").map((text) => ({ text }))}
          />
        </div>
      </div>
    </div>
  );
}
