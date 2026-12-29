"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDashboardOverview } from "./use-dashboard-overview";
import {
  buildTrajectorySeries,
  computeCategoryHealth,
  computeOverviewKpis,
  computeSeverityDistribution,
  computeVerificationBreakdown,
  filterOverviewData,
  filterPriorityFindings,
} from "./selectors";
import { ActiveScanMonitor } from "./components/active-scan-monitor";
import { KpiTelemetryStrip } from "./components/kpi-telemetry-strip";
import { OverviewHeaderBar } from "./components/overview-header-bar";
import { OverviewSkeleton } from "./components/overview-skeleton";
import { PostureTrajectoryPanel } from "./components/posture-trajectory-panel";
import { PriorityTriagePanel } from "./components/priority-triage-panel";
import { QuickAuditBar } from "./components/quick-audit-bar";
import { RiskAnalyticsGrid } from "./components/risk-analytics-grid";
import { WorkspacePulseRail } from "./components/workspace-pulse-rail";
import type { TimeWindow, TriageQuickFilter } from "./types";

export function DashboardOverviewView() {
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("90d");
  const [projectId, setProjectId] = useState<string>("all");
  const [triageFilter, setTriageFilter] = useState<TriageQuickFilter>("all_open");

  const {
    scans,
    findings,
    targets,
    projects,
    reports,
    auditLogs,
    activeScan,
    activeStatus,
    loading,
    refreshing,
    lastUpdatedAt,
    error,
    widgetWarnings,
    refresh,
  } = useDashboardOverview();

  const scoped = useMemo(
    () => filterOverviewData({ scans, findings, targets }, { timeWindow, projectId }),
    [scans, findings, targets, timeWindow, projectId]
  );

  const kpis = useMemo(
    () => computeOverviewKpis(scoped.scans, scoped.findings, scoped.targets),
    [scoped]
  );

  const trajectory = useMemo(
    () => buildTrajectorySeries(scoped.scans, scoped.targets),
    [scoped.scans, scoped.targets]
  );

  const severitySegments = useMemo(
    () => computeSeverityDistribution(scoped.findings),
    [scoped.findings]
  );

  const verificationSegments = useMemo(
    () => computeVerificationBreakdown(scoped.findings),
    [scoped.findings]
  );

  const categoryHealth = useMemo(
    () => computeCategoryHealth(scoped.scans, scoped.findings),
    [scoped.scans, scoped.findings]
  );

  const priorityFindings = useMemo(
    () => filterPriorityFindings(scoped.findings, triageFilter),
    [scoped.findings, triageFilter]
  );

  if (loading) {
    return <OverviewSkeleton />;
  }

  const activeTargetDomain = activeScan
    ? targets.find((t) => t.id === activeScan.target_id)?.domain || activeScan.id.slice(0, 8)
    : "";

  return (
    <div className="space-y-6">
      <OverviewHeaderBar
        timeWindow={timeWindow}
        onTimeWindowChange={setTimeWindow}
        projectId={projectId}
        onProjectIdChange={setProjectId}
        projects={projects}
        refreshing={refreshing}
        lastUpdatedAt={lastUpdatedAt}
        onRefresh={() => void refresh()}
      />

      {error && (
        <div
          className="rounded-control bg-status-critical-bg border border-status-critical-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-status-critical-fg"
          role="alert"
        >
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {widgetWarnings.length > 0 && !error && (
        <div
          role="status"
          className="rounded-control bg-elevated border border-subtle px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary"
        >
          <span>Partial load: {widgetWarnings.join(" ")}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="text-accent hover:underline font-medium"
          >
            Retry widgets
          </button>
        </div>
      )}

      {activeScan && (
        <ActiveScanMonitor
          scan={activeScan}
          status={activeStatus}
          targetDomain={activeTargetDomain}
        />
      )}

      <KpiTelemetryStrip kpis={kpis} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <PostureTrajectoryPanel series={trajectory} />
          <RiskAnalyticsGrid
            severitySegments={severitySegments}
            verificationSegments={verificationSegments}
            categoryHealth={categoryHealth}
          />
          <PriorityTriagePanel
            findings={priorityFindings}
            totalOpenCount={kpis.openFindingsCount}
            filter={triageFilter}
            onFilterChange={setTriageFilter}
          />
        </div>

        <div className="lg:col-span-4 space-y-6">
          <WorkspacePulseRail
            scans={scoped.scans}
            targets={scoped.targets}
            reports={reports}
            auditLogs={auditLogs}
          />
        </div>
      </div>

      <QuickAuditBar />
    </div>
  );
}
