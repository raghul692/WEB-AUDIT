"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ExternalLink, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { Button } from "@/components/ui/button";
import { CodeWell } from "@/components/ui/code-well";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableRowsSkeleton } from "@/components/ui/skeleton";

interface CiGatePolicy {
  id: string;
  name: string;
  project_id: string | null;
  max_critical: number;
  max_high: number;
  min_coverage_pct: number;
  block_on_incomplete: boolean;
}

interface ScanSummary {
  id: string;
  state: string;
  coverage_pct: number | null;
  risk_score: number | null;
}

interface EvaluateResult {
  decision: "pass" | "fail";
  reasons: string[];
  critical_count: number;
  high_count: number;
  coverage_pct: number | null;
  scan_state: string;
}

export default function CiCdReleaseGatesPage() {
  const [policies, setPolicies] = useState<CiGatePolicy[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [scans, setScans] = useState<ScanSummary[]>([]);
  const [selectedScanId, setSelectedScanId] = useState<string>("");

  const [policyName, setPolicyName] = useState("Default Release Gate");
  const [maxCritical, setMaxCritical] = useState("0");
  const [maxHigh, setMaxHigh] = useState("2");
  const [minCoverage, setMinCoverage] = useState("80");
  const [blockIncomplete, setBlockIncomplete] = useState(true);
  const [ciTab, setCiTab] = useState<"github" | "gitlab">("github");
  const [apiOrigin, setApiOrigin] = useState(
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
  );

  const [evalResult, setEvalResult] = useState<EvaluateResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const envUrl = process.env.NEXT_PUBLIC_API_URL;
    if (envUrl) {
      setApiOrigin(envUrl.replace(/\/+$/, ""));
    } else if (typeof window !== "undefined") {
      setApiOrigin(window.location.origin);
    }
  }, []);

  const syncFormFromPolicy = useCallback((p: CiGatePolicy | null) => {
    if (!p) {
      setPolicyName("Default Release Gate");
      setMaxCritical("0");
      setMaxHigh("2");
      setMinCoverage("80");
      setBlockIncomplete(true);
      return;
    }
    setPolicyName(p.name);
    setMaxCritical(String(p.max_critical));
    setMaxHigh(String(p.max_high));
    setMinCoverage(String(p.min_coverage_pct));
    setBlockIncomplete(Boolean(p.block_on_incomplete));
  }, []);

  const loadGateData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [pRaw, sRaw] = await Promise.all([
        apiJson<unknown>("/api/v1/ci-gates"),
        apiJson<unknown>("/api/v1/scans?limit=10"),
      ]);
      const pList = normalizeList<CiGatePolicy>(pRaw);
      const sList = normalizeList<ScanSummary>(sRaw);
      setPolicies(pList);
      setScans(sList);

      const activePolicy = pList[0] ?? null;
      setSelectedId(activePolicy?.id ?? "");
      syncFormFromPolicy(activePolicy);
      setSelectedScanId((prev) => (sList.some((s) => s.id === prev) ? prev : sList[0]?.id ?? ""));
      setSyncedAt(new Date().toISOString());
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load CI/CD release gate policies."
      );
    } finally {
      setLoading(false);
    }
  }, [syncFormFromPolicy]);

  useEffect(() => {
    void loadGateData();
  }, [loadGateData]);

  const activePolicy = policies.find((p) => p.id === selectedId) || null;

  async function runEvaluate(policyId: string, scanId: string) {
    if (!policyId || !scanId) {
      setEvalResult(null);
      return;
    }
    setEvaluating(true);
    try {
      const res = await apiJson<EvaluateResult>("/api/v1/ci-gates/evaluate", {
        method: "POST",
        body: JSON.stringify({ policy_id: policyId, scan_run_id: scanId }),
      });
      setEvalResult(res);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Gate evaluation failed.");
    } finally {
      setEvaluating(false);
    }
  }

  useEffect(() => {
    if (selectedId && selectedScanId) {
      void runEvaluate(selectedId, selectedScanId);
    } else {
      setEvalResult(null);
    }
  }, [selectedId, selectedScanId]);

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setLoadError("");
    setSavedNotice("");
    const payload = {
      name: policyName.trim() || "Release Gate",
      max_critical: Math.max(0, Number(maxCritical) || 0),
      max_high: Math.max(0, Number(maxHigh) || 0),
      min_coverage_pct: Math.min(100, Math.max(0, Number(minCoverage) || 0)),
      block_on_incomplete: blockIncomplete,
    };
    try {
      if (activePolicy) {
        const updated = await apiJson<CiGatePolicy>(`/api/v1/ci-gates/${activePolicy.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setPolicies((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        setSavedNotice(`Updated CI gate policy "${updated.name}".`);
        if (selectedScanId) await runEvaluate(updated.id, selectedScanId);
      } else {
        const created = await apiJson<CiGatePolicy>("/api/v1/ci-gates", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setPolicies((prev) => [created, ...prev]);
        setSelectedId(created.id);
        setSavedNotice(`Created CI gate policy "${created.name}".`);
        if (selectedScanId) await runEvaluate(created.id, selectedScanId);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to save CI gate policy.");
    } finally {
      setSaving(false);
    }
  }

  function handleCreateNewBlank() {
    setSelectedId("");
    setEvalResult(null);
    setPolicyName(`Gate Policy ${policies.length + 1}`);
    setMaxCritical("0");
    setMaxHigh("2");
    setMinCoverage("80");
    setBlockIncomplete(true);
    setSavedNotice("");
  }

  async function handleDeletePolicy() {
    if (!activePolicy) return;
    setDeleting(true);
    setLoadError("");
    setSavedNotice("");
    try {
      await apiJson(`/api/v1/ci-gates/${activePolicy.id}`, { method: "DELETE" });
      const remaining = policies.filter((p) => p.id !== activePolicy.id);
      setPolicies(remaining);
      const next = remaining[0] ?? null;
      setSelectedId(next?.id ?? "");
      syncFormFromPolicy(next);
      setSavedNotice(`Deleted policy "${activePolicy.name}".`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to delete CI gate policy.");
    } finally {
      setDeleting(false);
    }
  }

  const githubYaml = [
    "name: Website Audit Release Gate",
    "on: [pull_request]",
    "jobs:",
    "  audit-gate:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - name: Evaluate Website Audit Gate",
    "        env:",
    "          WA_API_KEY: ${{ secrets.WEBSITE_AUDIT_KEY }}",
    `          WA_API_URL: "${apiOrigin}"`,
    `          WA_POLICY_ID: "${selectedId || "<create-and-save-policy>"}"`,
    "        run: |",
    '          curl -fsSL -X POST "$WA_API_URL/api/v1/ci-gates/evaluate" \\',
    '            -H "X-API-Key: $WA_API_KEY" -H "Content-Type: application/json" \\',
    '            -d "{\\"policy_id\\":\\"$WA_POLICY_ID\\",\\"scan_run_id\\":\\"$WA_SCAN_ID\\"}"',
  ];

  const gitlabYaml = [
    "website_audit_gate:",
    "  stage: test",
    "  image: curlimages/curl:8.11.1",
    "  variables:",
    `    WA_API_URL: "${apiOrigin}"`,
    "  script:",
    `    - 'curl -fsSL -X POST "$WA_API_URL/api/v1/ci-gates/evaluate" -H "X-API-Key: $WA_API_KEY" -H "Content-Type: application/json" -d "{\\"policy_id\\":\\"${selectedId || "<policy-id>"}\\",\\"scan_run_id\\":\\"$WA_SCAN_ID\\"}"'`,
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="CI/CD release gates"
        subtitle="Persist deterministic severity and coverage thresholds, then evaluate real scan runs before production deploys."
        badge="Release policy"
        syncedAt={syncedAt}
        refreshing={loading}
        onRefresh={() => void loadGateData()}
        actions={
          <>
            <Button type="button" variant="outline" size="sm" onClick={handleCreateNewBlank}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New policy</span>
            </Button>
            {activePolicy && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={deleting}
                onClick={() => void handleDeletePolicy()}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete</span>
              </Button>
            )}
          </>
        }
      />

      {loadError && (
        <div
          role="alert"
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 text-sm text-status-critical-fg flex flex-wrap items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void loadGateData()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          className="rounded-control bg-status-verified-bg border border-status-verified-border px-3.5 py-2.5 text-sm text-status-verified-fg"
        >
          {savedNotice}
        </div>
      )}

      {loading ? (
        <TableRowsSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSavePolicy}
            className="lg:col-span-5 rounded-outer panel-machined border border-subtle overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-rail border-b border-subtle flex items-center justify-between">
              <span className="text-sm font-semibold text-ink-primary">Gate thresholds</span>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {policies.length} saved
              </span>
            </div>

            <div className="p-5 space-y-4">
              {policies.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="ci-policy-select" className="block text-xs font-medium text-ink-secondary">
                    Saved policies ({policies.length})
                  </label>
                  <select
                    id="ci-policy-select"
                    value={selectedId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedId(id);
                      syncFormFromPolicy(policies.find((p) => p.id === id) || null);
                    }}
                    className="w-full h-9 px-3 rounded-control bg-code border border-strong text-xs text-ink-primary"
                  >
                    {policies.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Crit ≤ {p.max_critical}, High ≤ {p.max_high}, Cov ≥ {p.min_coverage_pct}%)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <Input
                label="Policy name"
                required
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Max critical"
                  type="number"
                  min={0}
                  value={maxCritical}
                  onChange={(e) => setMaxCritical(e.target.value)}
                  className="tabular-nums"
                />
                <Input
                  label="Max high"
                  type="number"
                  min={0}
                  value={maxHigh}
                  onChange={(e) => setMaxHigh(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <Input
                label="Minimum engine coverage (%)"
                type="number"
                min={0}
                max={100}
                value={minCoverage}
                onChange={(e) => setMinCoverage(e.target.value)}
                className="tabular-nums"
              />
              <label className="flex items-center gap-2.5 min-h-8 text-sm text-ink-primary cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={blockIncomplete}
                  onChange={(e) => setBlockIncomplete(e.target.checked)}
                />
                <span>Block when scan is incomplete</span>
              </label>
              <Button type="submit" loading={saving} className="w-full">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{activePolicy ? "Update gate policy" : "Create policy"}</span>
              </Button>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-outer panel-machined border border-subtle overflow-hidden">
              <div className="px-5 py-3.5 bg-rail border-b border-subtle flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink-primary">Live run evaluation</h2>
                {evalResult && (
                  <span
                    className={`px-2.5 py-0.5 rounded-tag border text-xs font-medium tabular-nums ${
                      evalResult.decision === "fail"
                        ? "text-status-critical-fg bg-status-critical-bg border-status-critical-border"
                        : "text-status-verified-fg bg-status-verified-bg border-status-verified-border"
                    }`}
                  >
                    {evalResult.decision === "fail" ? "Blocked (Exit 1)" : "Passed (Exit 0)"}
                  </span>
                )}
              </div>

              <div className="p-5 space-y-4">
                {scans.length > 0 && (
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-52 space-y-1.5">
                      <label htmlFor="ci-scan-select" className="block text-xs font-medium text-ink-secondary">
                        Evaluate against scan run
                      </label>
                      <select
                        id="ci-scan-select"
                        value={selectedScanId}
                        onChange={(e) => setSelectedScanId(e.target.value)}
                        className="w-full h-9 px-3 rounded-control bg-code border border-strong text-xs font-mono text-ink-primary"
                      >
                        {scans.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.id.slice(0, 8)} · {s.state} · Cov{" "}
                            {typeof s.coverage_pct === "number" ? `${s.coverage_pct}%` : "N/A"}
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedScanId && (
                      <Link
                        href={`/dashboard/scan/${selectedScanId}`}
                        className="h-9 px-3 rounded-control border border-strong text-xs font-medium text-ink-primary hover:bg-interactive inline-flex items-center gap-1.5 transition-colors duration-quick"
                      >
                        <span>Inspect scan</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                )}

                {!activePolicy ? (
                  <p className="text-sm text-ink-secondary">
                    Save a CI gate policy on the left to evaluate it against your workspace scan runs.
                  </p>
                ) : evaluating ? (
                  <p className="text-sm text-ink-muted">Evaluating policy…</p>
                ) : evalResult ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                      <div className="rounded-control bg-code border border-subtle p-3">
                        <div className="text-ink-muted">Critical</div>
                        <div className="text-base font-semibold text-ink-primary mt-0.5">
                          {evalResult.critical_count} / {activePolicy.max_critical}
                        </div>
                      </div>
                      <div className="rounded-control bg-code border border-subtle p-3">
                        <div className="text-ink-muted">High</div>
                        <div className="text-base font-semibold text-ink-primary mt-0.5">
                          {evalResult.high_count} / {activePolicy.max_high}
                        </div>
                      </div>
                      <div className="rounded-control bg-code border border-subtle p-3">
                        <div className="text-ink-muted">Coverage</div>
                        <div className="text-base font-semibold text-accent mt-0.5">
                          {evalResult.coverage_pct !== null ? `${evalResult.coverage_pct}%` : "N/A"}
                        </div>
                      </div>
                      <div className="rounded-control bg-code border border-subtle p-3">
                        <div className="text-ink-muted">Run state</div>
                        <div className="text-base font-semibold text-ink-primary capitalize mt-0.5">
                          {evalResult.scan_state.replace(/_/g, " ")}
                        </div>
                      </div>
                    </div>

                    {evalResult.reasons.length > 0 && (
                      <ul className="list-disc pl-5 text-xs text-status-critical-fg space-y-1">
                        {evalResult.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-ink-secondary">Run a scan to evaluate this gate policy.</p>
                )}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink-primary">Pipeline integration</h2>
                <div
                  role="tablist"
                  aria-label="CI provider"
                  className="inline-flex p-0.5 rounded-control bg-rail border border-subtle"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ciTab === "github"}
                    onClick={() => setCiTab("github")}
                    className={`min-h-[44px] sm:min-h-[30px] px-3 rounded-tag text-xs font-medium transition-colors duration-quick ${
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
                    className={`min-h-[44px] sm:min-h-[30px] px-3 rounded-tag text-xs font-medium transition-colors duration-quick ${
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
      )}
    </div>
  );
}
