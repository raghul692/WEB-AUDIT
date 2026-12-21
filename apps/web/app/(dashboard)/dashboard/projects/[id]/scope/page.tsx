"use client";

import React, { useCallback, useEffect, useId, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { buildProjectSubnav } from "@/lib/subnav";
import { ContextSubnav } from "@/components/shells/context-subnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface TargetItem {
  id: string;
  domain: string;
  verified: boolean;
}

interface ScopeRuleItem {
  id?: string;
  pattern: string;
  is_include: boolean;
  rule_type: string;
  priority?: number;
}

function ruleMatchesPath(rule: ScopeRuleItem, path: string): boolean {
  if (rule.rule_type === "exact_path") {
    return path === rule.pattern;
  }
  const prefix = rule.pattern.endsWith("*") ? rule.pattern.slice(0, -1) : rule.pattern;
  return path.startsWith(prefix);
}

export default function ProjectScopeRulesPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const effectSelectId = useId();
  const matchTypeSelectId = useId();

  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [rules, setRules] = useState<ScopeRuleItem[]>([]);
  const [pattern, setPattern] = useState("");
  const [isInclude, setIsInclude] = useState(false);
  const [ruleType, setRuleType] = useState("path_prefix");
  const [testPath, setTestPath] = useState("/admin/users");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadScope = useCallback(async (targetId: string) => {
    setSelectedId(targetId);
    setErr("");
    try {
      const s = await apiJson<{ rules?: ScopeRuleItem[] }>(`/api/v1/targets/${targetId}/scope`);
      setRules(Array.isArray(s.rules) ? s.rules : []);
    } catch (e) {
      setRules([]);
      setErr(e instanceof Error ? e.message : "Failed to load scope rules for target.");
    }
  }, []);

  const loadTargets = useCallback(async () => {
    setErr("");
    try {
      const res = await apiJson<unknown>(`/api/v1/targets?project_id=${projectId}`);
      const list = normalizeList<TargetItem>(res);
      setTargets(list);
      if (list.length > 0) {
        await loadScope(list[0].id);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load targets.");
    }
  }, [projectId, loadScope]);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  function addRule() {
    if (!pattern.trim()) return;
    setRules((prev) => [
      ...prev,
      { pattern: pattern.trim(), is_include: isInclude, rule_type: ruleType, priority: prev.length },
    ]);
    setPattern("");
  }

  async function publishScope() {
    if (!selectedId) return;
    setSaving(true);
    setMsg("");
    setErr("");
    try {
      await apiJson(`/api/v1/targets/${selectedId}/scope`, {
        method: "PUT",
        body: JSON.stringify({
          rules: rules.map((r, i) => ({
            rule_type: r.rule_type || "path_prefix",
            pattern: r.pattern,
            is_include: r.is_include,
            priority: i,
          })),
        }),
      });
      setMsg("Scope snapshot updated. Exclusion rules deterministically override includes.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to publish scope.");
    } finally {
      setSaving(false);
    }
  }

  const matchedExclude = rules.find((r) => !r.is_include && ruleMatchesPath(r, testPath));
  const matchedInclude = rules.find((r) => r.is_include && ruleMatchesPath(r, testPath));

  const subnav = buildProjectSubnav(projectId, { targets: targets.length });

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/dashboard/projects/${projectId}`}
                className="min-h-[24px] inline-flex items-center text-xs text-ink-secondary hover:text-ink-primary"
              >
                ← Back to Project
              </Link>
              <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-muted">
                Project-scoped
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-ink-primary tracking-tight mt-1">
              Scope rules &amp; safety policy
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              Control included paths, exclusions, and crawl ceilings. Exclusion rules always take precedence.
            </p>
          </div>
          <Button loading={saving} onClick={() => void publishScope()} disabled={!selectedId}>
            Publish scope
          </Button>
        </div>
        <ContextSubnav items={subnav} ariaLabel="Project navigation" />
      </div>

      {err && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{err}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => (selectedId ? void loadScope(selectedId) : void loadTargets())}
          >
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {targets.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={selectedId === t.id}
                onClick={() => void loadScope(t.id)}
                className={`h-9 min-h-11 sm:min-h-9 px-3 rounded-control border text-xs transition-colors duration-quick ${
                  selectedId === t.id
                    ? "bg-interactive border-focus text-ink-primary"
                    : "bg-sheet border-subtle text-ink-secondary hover:border-strong"
                }`}
              >
                <span className="font-mono">{t.domain}</span> ({t.verified ? "Verified" : "Public"})
              </button>
            ))}
          </div>

          <div className="rounded-inner bg-sheet border border-subtle p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3 space-y-1.5">
                <label
                  htmlFor={effectSelectId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Effect
                </label>
                <select
                  id={effectSelectId}
                  value={isInclude ? "include" : "exclude"}
                  onChange={(e) => setIsInclude(e.target.value === "include")}
                  className="w-full h-9 min-h-11 sm:min-h-9 px-2.5 rounded-control bg-code border border-strong text-sm text-ink-primary focus:border-focus"
                >
                  <option value="exclude">Exclude</option>
                  <option value="include">Include</option>
                </select>
              </div>
              <div className="sm:col-span-3 space-y-1.5">
                <label
                  htmlFor={matchTypeSelectId}
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Match type
                </label>
                <select
                  id={matchTypeSelectId}
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value)}
                  className="w-full h-9 min-h-11 sm:min-h-9 px-2.5 rounded-control bg-code border border-strong text-sm text-ink-primary focus:border-focus"
                >
                  <option value="path_prefix">Path prefix</option>
                  <option value="exact_path">Exact path</option>
                </select>
              </div>
              <div className="sm:col-span-4">
                <Input
                  label="Pattern"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  placeholder="/admin/*"
                  className="font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <Button type="button" variant="outline" onClick={addRule} className="w-full">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </Button>
              </div>
            </div>

            <div className="rounded-control border border-subtle overflow-x-auto bg-code">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-subtle text-xs font-medium text-ink-muted">
                    <th className="py-2 px-3">Effect</th>
                    <th className="py-2 px-3">Match type</th>
                    <th className="py-2 px-3">Pattern</th>
                    <th className="py-2 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle text-sm">
                  {rules.map((r, i) => (
                    <tr key={`${r.pattern}-${i}`}>
                      <td className="py-2 px-3">
                        <span
                          className={`text-xs font-medium ${
                            r.is_include ? "text-status-verified-fg" : "text-status-critical-fg"
                          }`}
                        >
                          {r.is_include ? "Include" : "Exclude"}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-xs text-ink-secondary">
                        {r.rule_type === "exact_path" ? "Exact path" : "Path prefix"}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-ink-primary">{r.pattern}</td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setRules((prev) => prev.filter((_, idx) => idx !== i))}
                          aria-label={`Remove rule ${r.pattern}`}
                          className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-8 sm:min-h-8 rounded-control text-ink-muted hover:text-status-critical-fg hover:bg-interactive transition-colors duration-quick"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {rules.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-5 px-3 text-center text-xs text-ink-muted">
                        No custom path rules defined. Default origin-bounded crawl applies.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-inner bg-sheet border border-subtle p-4 space-y-2.5">
            <Input
              label="Test a path against active rules"
              value={testPath}
              onChange={(e) => setTestPath(e.target.value)}
              className="font-mono"
            />
            <div className="text-xs">
              {matchedExclude ? (
                <span className="text-status-critical-fg font-medium">
                  Excluded by <span className="font-mono">{matchedExclude.pattern}</span> (
                  {matchedExclude.rule_type === "exact_path" ? "exact match" : "prefix match"})
                </span>
              ) : matchedInclude ? (
                <span className="text-status-verified-fg font-medium">
                  Explicitly included by <span className="font-mono">{matchedInclude.pattern}</span> (
                  {matchedInclude.rule_type === "exact_path" ? "exact match" : "prefix match"})
                </span>
              ) : (
                <span className="text-ink-secondary">
                  Allowed within bounded same-origin default scope
                </span>
              )}
            </div>
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
            <h2 className="text-base font-semibold text-ink-primary">Crawl limits</h2>
            <div className="divide-y divide-subtle text-xs">
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Max discovered pages</span>
                <span className="text-ink-primary font-medium tabular-nums">100 pages</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Max crawl depth</span>
                <span className="text-ink-primary font-medium tabular-nums">Profile snapshot (3–4)</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Max requests per run</span>
                <span className="text-ink-primary font-medium tabular-nums">500 requests</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Per-host concurrency</span>
                <span className="text-ink-primary font-medium tabular-nums">2 workers</span>
              </div>
            </div>
          </div>

          <div className="rounded-inner bg-sheet border border-subtle p-4 space-y-3">
            <h2 className="text-base font-semibold text-ink-primary">Safety guardrails</h2>
            <div className="divide-y divide-subtle text-xs">
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Block state-changing POST forms</span>
                <span className="text-status-verified-fg font-medium">Enforced</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Block checkout &amp; account deletion</span>
                <span className="text-status-verified-fg font-medium">Enforced</span>
              </div>
              <div className="py-2 flex justify-between gap-2">
                <span className="text-ink-secondary">Validate redirects vs private IPs</span>
                <span className="text-status-verified-fg font-medium">Enforced</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
