"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CodeWell } from "@/components/ui/code-well";

interface ScanSummary {
  id: string;
  coverage_pct: number | null;
  risk_score: number | null;
}

interface FindingSummary {
  severity: string;
  status: string;
}

export default function CiCdReleaseGatesPage() {
  const [maxCritical, setMaxCritical] = useState("0");
  const [maxHigh, setMaxHigh] = useState("2");
  const [minCoverage, setMinCoverage] = useState("85");
  const [blockReopened, setBlockReopened] = useState(true);
  const [ciTab, setCiTab] = useState<"github" | "gitlab">("github");
  const [savedNotice, setSavedNotice] = useState("");
  const [loadError, setLoadError] = useState("");

  const [latestScan, setLatestScan] = useState<ScanSummary | null>(null);
  const [critCount, setCritCount] = useState(0);
  const [highCount, setHighCount] = useState(0);

  const loadGateTelemetry = useCallback(async () => {
    setLoadError("");
    try {
      const [sRaw, fRaw] = await Promise.all([
        apiJson<unknown>("/api/v1/scans?limit=1"),
        apiJson<unknown>("/api/v1/findings?limit=100"),
      ]);
      const scans = normalizeList<ScanSummary>(sRaw);
      const findings = normalizeList<FindingSummary>(fRaw);
      setLatestScan(scans[0] ?? null);
      const open = findings.filter((x) => !["resolved", "false_positive"].includes(x.status));
      setCritCount(open.filter((x) => x.severity === "critical").length);
      setHighCount(open.filter((x) => x.severity === "high").length);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load latest scan telemetry for gate evaluation."
      );
    }
  }, []);

  useEffect(() => {
    loadGateTelemetry();
  }, [loadGateTelemetry]);

  const cov = latestScan?.coverage_pct ?? 0;
  const gateBlocked =
    critCount > Number(maxCritical) ||
    highCount > Number(maxHigh) ||
    (latestScan?.coverage_pct !== null && latestScan !== null && cov < Number(minCoverage));

  const githubYaml = [
    "name: Website Audit Release Gate",
    "on: [pull_request]",
    "jobs:",
    "  audit-gate:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: your-org/website-audit-gate@v1",
    "        with:",
    "          api-key: ${{ secrets.WEBSITE_AUDIT_KEY }}",
    `          max-critical: ${maxCritical}`,
    `          max-high: ${maxHigh}`,
    `          min-coverage: ${minCoverage}`,
    `          block-reopened: ${blockReopened}`,
  ];

  const gitlabYaml = [
    "website_audit_gate:",
    "  stage: test",
    "  image: ghcr.io/your-org/audit-cli:1.1",
    "  script:",
    `    - wa-cli gate --max-critical ${maxCritical} --max-high ${maxHigh} --min-coverage ${minCoverage}`,
  ];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-ink-primary tracking-tight">
            CI/CD release gates
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Enforce automated pass/fail thresholds against live scan telemetry before production deploys.
          </p>
        </div>
        <Button onClick={() => setSavedNotice("Policy thresholds updated for pipeline snippet.")}>
          Save policy
        </Button>
      </section>

      <div className="rounded-md bg-sheet border border-subtle border-l-2 border-l-status-medium-fg px-4 py-2.5 text-sm text-ink-secondary">
        Dedicated server-side policy storage is pending. Thresholds below evaluate live against your workspace&apos;s latest scan and open findings and generate ready-to-paste CI YAML.
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-md bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </span>
          <Button variant="outline" size="sm" onClick={loadGateTelemetry}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          className="rounded-md bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {savedNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 rounded-lg bg-sheet border border-subtle p-5 space-y-4">
          <h2 className="text-base font-medium text-ink-primary">Gate thresholds</h2>
          <Input
            label="Maximum critical findings"
            type="number"
            min={0}
            value={maxCritical}
            onChange={(e) => setMaxCritical(e.target.value)}
            hint="Fail deployment if open critical count exceeds limit"
            className="tabular-nums"
          />
          <Input
            label="Maximum high findings"
            type="number"
            min={0}
            value={maxHigh}
            onChange={(e) => setMaxHigh(e.target.value)}
            hint="Fail deployment if open high count exceeds limit"
            className="tabular-nums"
          />
          <Input
            label="Minimum engine coverage (%)"
            type="number"
            min={0}
            max={100}
            value={minCoverage}
            onChange={(e) => setMinCoverage(e.target.value)}
            hint="Require minimum percentage of applicable engines to complete"
            className="tabular-nums"
          />
          <label className="flex items-center gap-2.5 min-h-8 text-sm text-ink-primary cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={blockReopened}
              onChange={(e) => setBlockReopened(e.target.checked)}
              className="w-4 h-4 rounded border-strong bg-code accent-action"
            />
            <span>Block on reopened issues</span>
          </label>
        </section>

        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-lg bg-elevated border border-subtle p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium text-ink-primary">Latest run evaluation</h2>
              <span
                className={`px-2.5 py-0.5 rounded border text-xs font-medium tabular-nums ${
                  gateBlocked
                    ? "text-status-critical-fg bg-status-critical-bg border-status-critical-border"
                    : "text-status-verified-fg bg-status-verified-bg border-status-verified-border"
                }`}
              >
                {gateBlocked ? "Blocked (Exit 1)" : "Passed (Exit 0)"}
              </span>
            </div>
            <p className="text-sm text-ink-secondary tabular-nums">
              Evaluated against workspace findings ({critCount} Critical, {highCount} High)
              {latestScan ? (
                <>
                  {" "}and run <span className="font-mono text-xs text-ink-primary">{latestScan.id.slice(0, 8)}</span>{" "}
                  ({latestScan.coverage_pct !== null ? `${cov.toFixed(1)}% coverage` : "coverage N/A"}).
                </>
              ) : (
                "."
              )}
            </p>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium text-ink-primary">Pipeline integration</h2>
              <div
                role="tablist"
                aria-label="CI provider"
                className="inline-flex p-0.5 rounded-md bg-rail border border-subtle"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={ciTab === "github"}
                  onClick={() => setCiTab("github")}
                  className={`min-h-11 sm:min-h-8 min-w-6 px-3 rounded text-xs font-medium transition-colors duration-quick ${
                    ciTab === "github"
                      ? "bg-interactive text-ink-primary"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  GitHub Actions
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={ciTab === "gitlab"}
                  onClick={() => setCiTab("gitlab")}
                  className={`min-h-11 sm:min-h-8 min-w-6 px-3 rounded text-xs font-medium transition-colors duration-quick ${
                    ciTab === "gitlab"
                      ? "bg-interactive text-ink-primary"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  GitLab CI
                </button>
              </div>
            </div>
            <CodeWell
              label={ciTab === "github" ? ".github/workflows/audit-gate.yml" : ".gitlab-ci.yml"}
              lines={(ciTab === "github" ? githubYaml : gitlabYaml).map((text) => ({ text }))}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
