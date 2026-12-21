"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Info, ShieldAlert } from "lucide-react";
import {
  API_ENDPOINTS_PREVIEW,
  AXE_RULES_PREVIEW,
  BACKEND_EVIDENCE_PREVIEW,
  BROWSER_COMPAT_PREVIEW,
  CONTENT_TRUST_PREVIEW,
  CWV_METRICS_PREVIEW,
  DB_POLICIES_PREVIEW,
  FRONTEND_ISSUES_PREVIEW,
  INFRA_CHECKS_PREVIEW,
  MANUAL_A11Y_CHECKLIST_PREVIEW,
  MOBILE_VIEWPORTS_PREVIEW,
  PRIVACY_COOKIES_PREVIEW,
  PWA_CHECKS_PREVIEW,
  RELIABILITY_ROUTES_PREVIEW,
  SECURITY_TEMPLATES_PREVIEW,
  SEO_CONFLICTS_PREVIEW,
  type ContentTrustEntry,
  type ManualA11yCheck,
} from "@/data/engines-preview";
import { AUDIT_ENGINES, type EngineId } from "@/lib/engines";
import { EvidenceSourceBadge } from "@/components/evidence-source-badge";
import { PreviewBanner } from "@/components/preview-banner";
import { Button } from "@/components/ui/button";

export interface EngineSpecializedViewerProps {
  readonly engineId: EngineId;
}

export function EngineSpecializedViewer({ engineId }: EngineSpecializedViewerProps) {
  const def = AUDIT_ENGINES.find((e) => e.id === engineId);
  const [manualChecks, setManualChecks] = useState<readonly ManualA11yCheck[]>(MANUAL_A11Y_CHECKLIST_PREVIEW);
  const [contentItems, setContentItems] = useState<readonly ContentTrustEntry[]>(CONTENT_TRUST_PREVIEW);
  const [dismissDraftId, setDismissDraftId] = useState<string | null>(null);
  const [dismissReason, setDismissReason] = useState("");

  if (!def) return null;

  function cycleManualStatus(id: string) {
    setManualChecks((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next =
          item.status === "needs_review"
            ? "verified"
            : item.status === "verified"
            ? "not_applicable"
            : "needs_review";
        return { ...item, status: next };
      })
    );
  }

  function submitDismissal(id: string) {
    if (dismissReason.trim().length < 8) return;
    setContentItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: "dismissed", dismissalRationale: dismissReason.trim() }
          : item
      )
    );
    setDismissDraftId(null);
    setDismissReason("");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-subtle">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-accent">#{String(def.number).padStart(2, "0")}</span>
            <h3 className="text-base font-semibold text-ink-primary">{def.name}</h3>
            <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-[11px] text-ink-secondary uppercase">
              {def.mode === "deep" ? "Deep mode only" : "Public + Deep"}
            </span>
          </div>
          <p className="text-xs text-ink-secondary mt-1">{def.summary}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {def.standards.map((std) => (
            <span key={std} className="px-2 py-0.5 rounded-tag bg-code border border-subtle text-[11px] text-ink-muted">
              {std}
            </span>
          ))}
        </div>
      </div>

      <div className="rounded-control bg-elevated border border-subtle px-3 py-2 text-xs text-ink-muted flex items-start gap-2">
        <Info className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
        <span><strong className="text-ink-secondary">Honesty caveat:</strong> {def.caveat}</span>
      </div>

      <PreviewBanner message="Preview mode · sample engine breakdown shown until backend telemetry endpoints are connected for this engine." />

      {engineId === "security_config" && (
        <div className="rounded-control border border-subtle overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2 px-3 font-medium">Standard / Pack</th>
                <th className="py-2 px-3 font-medium">Check</th>
                <th className="py-2 px-3 font-medium">Mode</th>
                <th className="py-2 px-3 font-medium">Version</th>
                <th className="py-2 px-3 font-medium">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {SECURITY_TEMPLATES_PREVIEW.map((t) => (
                <tr key={t.id}>
                  <td className="py-2 px-3 text-ink-secondary whitespace-nowrap">{t.standard}</td>
                  <td className="py-2 px-3">
                    <div className="font-medium text-ink-primary">{t.name}</div>
                    <div className="text-ink-muted">{t.note}</div>
                  </td>
                  <td className="py-2 px-3 uppercase text-ink-muted">{t.mode}</td>
                  <td className="py-2 px-3 font-mono text-ink-secondary">{t.version}</td>
                  <td className="py-2 px-3 text-ink-primary">{t.status.replace(/_/g, " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {engineId === "frontend_browser" && (
        <div className="divide-y divide-subtle rounded-control border border-subtle bg-code/40">
          {FRONTEND_ISSUES_PREVIEW.map((item, i) => (
            <div key={i} className="p-3 flex flex-wrap items-start justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="font-medium text-ink-primary">
                  <span className="font-mono text-accent mr-2">{item.route}</span>
                  <span>{item.type.replace(/_/g, " ")}</span>
                </div>
                <p className="text-ink-muted">{item.detail}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-ink-muted">{item.viewport}</span>
                <span className={item.status === "passed" ? "text-status-verified-fg font-medium" : "text-status-critical-fg font-medium"}>
                  {item.status === "passed" ? "Passed" : "Issue"}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {engineId === "backend_runtime" && (
        <div className="space-y-2.5">
          {BACKEND_EVIDENCE_PREVIEW.map((ev, i) => (
            <div key={i} className="rounded-control bg-elevated border border-subtle p-3 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <EvidenceSourceBadge source={ev.source} />
                <span className="font-mono text-ink-primary">{ev.reference}</span>
                {ev.gitSha && <span className="font-mono text-ink-muted">SHA {ev.gitSha}</span>}
              </div>
              <p className="text-ink-secondary">{ev.summary}</p>
            </div>
          ))}
        </div>
      )}

      {engineId === "api_contract" && (
        <div className="rounded-control border border-subtle overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2 px-3 font-medium">Method</th>
                <th className="py-2 px-3 font-medium">Endpoint</th>
                <th className="py-2 px-3 font-medium">OpenAPI 3.2.1</th>
                <th className="py-2 px-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {API_ENDPOINTS_PREVIEW.map((ep, idx) => (
                <tr key={idx}>
                  <td className="py-2 px-3 font-mono text-accent">{ep.method}</td>
                  <td className="py-2 px-3 font-mono text-ink-primary">{ep.path}</td>
                  <td className="py-2 px-3 text-ink-secondary">{ep.documented ? "Documented" : "Undocumented candidate"}</td>
                  <td className="py-2 px-3">
                    <span className={ep.status === "matched" ? "text-status-verified-fg" : "text-status-high-fg"}>
                      {ep.status}
                    </span>
                    <div className="text-ink-muted">{ep.note}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {engineId === "db_security" && (
        <div className="rounded-control border border-subtle overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2 px-3 font-medium">Table</th>
                <th className="py-2 px-3 font-medium">RLS</th>
                <th className="py-2 px-3 font-medium">Role Grant</th>
                <th className="py-2 px-3 font-medium">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {DB_POLICIES_PREVIEW.map((p) => (
                <tr key={p.table}>
                  <td className="py-2 px-3 font-mono text-ink-primary">{p.table}</td>
                  <td className="py-2 px-3">{p.rlsEnabled ? <span className="text-status-verified-fg">Enabled</span> : <span className="text-status-critical-fg">Disabled</span>}</td>
                  <td className="py-2 px-3 text-ink-secondary">{p.roleGrant}</td>
                  <td className="py-2 px-3 text-ink-muted">{p.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {engineId === "performance_cwv" && (
        <div className="space-y-3">
          <div className="rounded-control bg-status-low-bg border border-status-low-border px-3 py-2 text-xs text-status-low-fg">
            <strong>LAB vs Field CrUX Separation:</strong> Values below are synthetic lab measurements (n=3 runs). Field CrUX p75 real-user metrics are <strong>not available</strong> until live origin traffic data is connected.
          </div>
          <div className="rounded-control border border-subtle overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-elevated border-b border-subtle text-ink-muted">
                <tr>
                  <th className="py-2 px-3 font-medium">Metric</th>
                  <th className="py-2 px-3 font-medium">Median (Lab)</th>
                  <th className="py-2 px-3 font-medium">Variance</th>
                  <th className="py-2 px-3 font-medium">Target</th>
                  <th className="py-2 px-3 font-medium">Element / Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle tabular-nums">
                {CWV_METRICS_PREVIEW.map((m) => (
                  <tr key={m.metric}>
                    <td className="py-2 px-3 font-semibold text-ink-primary">{m.metric}</td>
                    <td className="py-2 px-3 font-mono text-ink-primary">{m.median}</td>
                    <td className="py-2 px-3 font-mono text-ink-muted">{m.variance}</td>
                    <td className="py-2 px-3 text-ink-secondary">{m.target}</td>
                    <td className="py-2 px-3 text-ink-muted">{m.elementOrSource}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {engineId === "seo_indexability" && (
        <div className="rounded-control border border-subtle overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2 px-3 font-medium">URL</th>
                <th className="py-2 px-3 font-medium">robots.txt</th>
                <th className="py-2 px-3 font-medium">X-Robots-Tag</th>
                <th className="py-2 px-3 font-medium">Meta Robots</th>
                <th className="py-2 px-3 font-medium">Conflict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {SEO_CONFLICTS_PREVIEW.map((row) => (
                <tr key={row.url}>
                  <td className="py-2 px-3 font-mono text-ink-primary">{row.url}</td>
                  <td className="py-2 px-3 font-mono text-ink-secondary">{row.robotsTxt}</td>
                  <td className="py-2 px-3 font-mono text-ink-secondary">{row.xRobotsTag}</td>
                  <td className="py-2 px-3 font-mono text-ink-secondary">{row.metaRobots}</td>
                  <td className="py-2 px-3">
                    {row.conflict ? (
                      <span className="text-status-medium-fg">{row.conflict}</span>
                    ) : (
                      <span className="text-status-verified-fg">Aligned</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {engineId === "accessibility" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">Automated axe-core Rule Findings</h4>
            {AXE_RULES_PREVIEW.map((rule) => (
              <div key={rule.ruleId} className="rounded-control bg-elevated border border-subtle p-3 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-accent font-medium">{rule.ruleId}</span>
                    <span className="px-1.5 py-0.5 rounded-tag bg-status-high-bg border border-status-high-border text-status-high-fg uppercase text-[11px]">{rule.impact}</span>
                    <span className="text-ink-muted tabular-nums">{rule.nodes} node(s)</span>
                  </div>
                  <a href={rule.helpUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                    Rule docs <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
                <p className="text-ink-secondary">{rule.summary}</p>
                <p className="font-mono text-ink-muted text-[11px]">Selector: {rule.selector}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink-secondary uppercase tracking-wider">Manual Review Checklist (Required — not WCAG certification)</h4>
            <div className="divide-y divide-subtle rounded-control border border-subtle">
              {manualChecks.map((check) => (
                <div key={check.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-ink-primary mr-2">{check.area}</span>
                    <span className="text-ink-secondary">{check.prompt}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => cycleManualStatus(check.id)}
                    className={`min-h-[30px] px-2.5 rounded-tag border text-[11px] font-medium whitespace-nowrap ${
                      check.status === "verified"
                        ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                        : check.status === "not_applicable"
                        ? "bg-status-untested-bg border-subtle text-ink-muted"
                        : "bg-status-medium-bg border-status-medium-border text-status-medium-fg"
                    }`}
                  >
                    {check.status === "verified" ? "Verified (manual)" : check.status === "not_applicable" ? "Not applicable" : "Needs review"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {engineId === "content_trust" && (
        <div className="space-y-2.5">
          {contentItems.map((item) => (
            <div key={item.id} className="rounded-control bg-elevated border border-subtle p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-accent mr-2">{item.route}</span>
                  <span className="font-semibold text-ink-primary">{item.signal}</span>
                </div>
                {item.status === "dismissed" ? (
                  <span className="text-ink-muted">Dismissed</span>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => setDismissDraftId(item.id)}>
                    Dismiss with rationale
                  </Button>
                )}
              </div>
              <p className="text-ink-muted italic">&ldquo;{item.excerpt}&rdquo;</p>
              {item.dismissalRationale && (
                <p className="text-status-verified-fg">Rationale: {item.dismissalRationale}</p>
              )}
              {dismissDraftId === item.id && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Enter rationale (min 8 characters)"
                    value={dismissReason}
                    onChange={(e) => setDismissReason(e.target.value)}
                    className="flex-1 min-w-[200px] h-8 px-2.5 rounded-control bg-code border border-strong text-xs text-ink-primary"
                  />
                  <Button type="button" size="sm" onClick={() => submitDismissal(item.id)}>Save</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDismissDraftId(null)}>Cancel</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {engineId === "mobile_experience" && (
        <div className="rounded-control border border-subtle overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2 px-3 font-medium">Viewport</th>
                <th className="py-2 px-3 font-medium">Orientation</th>
                <th className="py-2 px-3 font-medium">Overflow</th>
                <th className="py-2 px-3 font-medium">Small tap targets</th>
                <th className="py-2 px-3 font-medium">Sticky obstruction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {MOBILE_VIEWPORTS_PREVIEW.map((v) => (
                <tr key={v.label}>
                  <td className="py-2 px-3 text-ink-primary">{v.label} ({v.width}×{v.height})</td>
                  <td className="py-2 px-3 text-ink-secondary">{v.orientation}</td>
                  <td className="py-2 px-3 text-status-verified-fg">+{v.overflowPx}px</td>
                  <td className="py-2 px-3">{v.smallTapTargets}</td>
                  <td className="py-2 px-3">{v.stickyObstruction ? <span className="text-status-medium-fg">Detected</span> : <span className="text-status-verified-fg">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {engineId === "browser_compat" && (
        <div className="rounded-control border border-subtle overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-elevated border-b border-subtle text-ink-muted">
              <tr>
                <th className="py-2 px-3 font-medium">Browser</th>
                <th className="py-2 px-3 font-medium">First run</th>
                <th className="py-2 px-3 font-medium">Repeat run</th>
                <th className="py-2 px-3 font-medium">Worker digest</th>
                <th className="py-2 px-3 font-medium">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {BROWSER_COMPAT_PREVIEW.map((b) => (
                <tr key={b.browser}>
                  <td className="py-2 px-3 font-medium text-ink-primary">{b.browser}</td>
                  <td className="py-2 px-3">{b.firstRun === "flaky" ? <span className="inline-flex items-center gap-1 text-status-medium-fg"><AlertTriangle className="w-3 h-3" aria-hidden="true" /> Flaky</span> : <span className="text-status-verified-fg">{b.firstRun}</span>}</td>
                  <td className="py-2 px-3"><span className="inline-flex items-center gap-1 text-status-verified-fg"><CheckCircle2 className="w-3 h-3" aria-hidden="true" /> {b.repeatRun}</span></td>
                  <td className="py-2 px-3 font-mono text-ink-muted">{b.workerDigest}</td>
                  <td className="py-2 px-3 text-ink-secondary">{b.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {engineId === "pwa" && (
        <div className="divide-y divide-subtle rounded-control border border-subtle">
          {PWA_CHECKS_PREVIEW.map((p) => (
            <div key={p.key} className="p-3 flex flex-wrap items-start justify-between gap-2 text-xs">
              <div>
                <div className="font-medium text-ink-primary">{p.key}</div>
                <p className="text-ink-muted">{p.detail}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-tag bg-elevated border border-subtle text-ink-secondary">{p.classification.replace(/_/g, " ")}</span>
                <span className={p.status === "passed" ? "text-status-verified-fg" : p.status === "warning" ? "text-status-medium-fg" : "text-ink-muted"}>{p.status.replace(/_/g, " ")}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {engineId === "infra_dns_tls" && (
        <div className="divide-y divide-subtle rounded-control border border-subtle">
          {INFRA_CHECKS_PREVIEW.map((row) => (
            <div key={row.item} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-medium text-ink-primary">{row.item}</div>
                <div className="font-mono text-ink-secondary">{row.observed}</div>
              </div>
              <span className={row.status === "passed" ? "text-status-verified-fg" : row.status === "warning" ? "text-status-medium-fg" : "text-ink-muted"}>
                {row.status.replace(/_/g, " ")}
              </span>
            </div>
          ))}
        </div>
      )}

      {engineId === "reliability_routing" && (
        <div className="space-y-2.5">
          <div className="rounded-control bg-elevated border border-subtle px-3 py-2 text-xs text-ink-secondary flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
            <span>Bounded routing probe only — explicitly <strong>not load testing</strong> and <strong>not an uptime SLA guarantee</strong>.</span>
          </div>
          <div className="rounded-control border border-subtle overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead className="bg-elevated border-b border-subtle text-ink-muted">
                <tr>
                  <th className="py-2 px-3 font-medium">Path</th>
                  <th className="py-2 px-3 font-medium">HTTP</th>
                  <th className="py-2 px-3 font-medium">Hops</th>
                  <th className="py-2 px-3 font-medium">Observation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {RELIABILITY_ROUTES_PREVIEW.map((r) => (
                  <tr key={r.path}>
                    <td className="py-2 px-3 font-mono text-ink-primary">{r.path}</td>
                    <td className="py-2 px-3 font-mono">{r.httpStatus}</td>
                    <td className="py-2 px-3">{r.hops}</td>
                    <td className="py-2 px-3 text-ink-secondary">{r.issue || "OK"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {engineId === "privacy_consent" && (
        <div className="space-y-2.5">
          <div className="rounded-control bg-elevated border border-subtle px-3 py-2 text-xs text-ink-secondary">
            Technical cookie &amp; tracker inventory only — jurisdiction-specific legal compliance (DPDP Act, GDPR, CCPA) requires qualified legal review.
          </div>
          <div className="rounded-control border border-subtle overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-elevated border-b border-subtle text-ink-muted">
                <tr>
                  <th className="py-2 px-3 font-medium">Cookie</th>
                  <th className="py-2 px-3 font-medium">Category</th>
                  <th className="py-2 px-3 font-medium">3rd Party</th>
                  <th className="py-2 px-3 font-medium">Expiry</th>
                  <th className="py-2 px-3 font-medium">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {PRIVACY_COOKIES_PREVIEW.map((c) => (
                  <tr key={c.name}>
                    <td className="py-2 px-3 font-mono text-ink-primary">{c.name}</td>
                    <td className="py-2 px-3 text-ink-secondary">{c.category}</td>
                    <td className="py-2 px-3">{c.thirdParty ? "Yes" : "No"}</td>
                    <td className="py-2 px-3 text-ink-muted">{c.expires}</td>
                    <td className="py-2 px-3 font-mono text-ink-secondary">{c.secure ? "Secure" : "Insecure"} · SameSite={c.sameSite}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
