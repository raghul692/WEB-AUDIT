"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiJson } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { findActiveScan } from "./selectors";
import type {
  AuditLogItem,
  EngineJobItem,
  FindingItem,
  ProjectItem,
  ReportItem,
  ScanRunItem,
  ScanStatusSnapshot,
  TargetItem,
} from "./types";

interface EndpointSpec<T> {
  readonly url: string;
  readonly label: string;
  readonly setter: (items: T[]) => void;
}

export interface UseDashboardOverviewResult {
  readonly scans: readonly ScanRunItem[];
  readonly findings: readonly FindingItem[];
  readonly targets: readonly TargetItem[];
  readonly projects: readonly ProjectItem[];
  readonly reports: readonly ReportItem[];
  readonly auditLogs: readonly AuditLogItem[];
  readonly activeScan: ScanRunItem | null;
  readonly activeStatus: ScanStatusSnapshot | null;
  readonly activeEngines: readonly EngineJobItem[];
  readonly loading: boolean;
  readonly refreshing: boolean;
  readonly lastUpdatedAt: string | null;
  readonly error: string;
  readonly widgetWarnings: readonly string[];
  readonly refresh: () => Promise<void>;
}

const POLL_INTERVAL_MS = 4000;

async function settleEndpoint<T>(
  spec: EndpointSpec<T>,
  warnings: string[]
): Promise<boolean> {
  try {
    const payload = await apiJson<unknown>(spec.url);
    spec.setter(normalizeList<T>(payload));
    return true;
  } catch (err) {
    warnings.push(`${spec.label} unavailable.`);
    if (err instanceof Error && err.message && warnings.length === 1) {
      return false;
    }
    return false;
  }
}

export function useDashboardOverview(): UseDashboardOverviewResult {
  const [scans, setScans] = useState<ScanRunItem[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [activeStatus, setActiveStatus] = useState<ScanStatusSnapshot | null>(null);
  const [activeEngines, setActiveEngines] = useState<EngineJobItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [widgetWarnings, setWidgetWarnings] = useState<string[]>([]);

  const hasLoadedRef = useRef(false);

  const loadWorkspace = useCallback(async () => {
    const isInitial = !hasLoadedRef.current;
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setError("");

    const warnings: string[] = [];
    const results = await Promise.all([
      apiJson<unknown>("/api/v1/scans?limit=50").then(
        (res) => ({ ok: true as const, data: normalizeList<ScanRunItem>(res) }),
        (err) => ({ ok: false as const, err })
      ),
      apiJson<unknown>("/api/v1/findings?limit=100").then(
        (res) => ({ ok: true as const, data: normalizeList<FindingItem>(res) }),
        (err) => ({ ok: false as const, err })
      ),
      apiJson<unknown>("/api/v1/targets?limit=50").then(
        (res) => ({ ok: true as const, data: normalizeList<TargetItem>(res) }),
        (err) => ({ ok: false as const, err })
      ),
      apiJson<unknown>("/api/v1/projects?limit=50").then(
        (res) => ({ ok: true as const, data: normalizeList<ProjectItem>(res) }),
        (err) => ({ ok: false as const, err })
      ),
      apiJson<unknown>("/api/v1/reports?limit=6").then(
        (res) => ({ ok: true as const, data: normalizeList<ReportItem>(res) }),
        (err) => ({ ok: false as const, err })
      ),
      apiJson<unknown>("/api/v1/audit-logs?limit=6").then(
        (res) => ({ ok: true as const, data: normalizeList<AuditLogItem>(res) }),
        (err) => ({ ok: false as const, err })
      ),
    ]);

    const [scanRes, findingRes, targetRes, projectRes, reportRes, logRes] = results;
    let okCount = 0;

    if (scanRes.ok) { setScans(scanRes.data); okCount += 1; }
    else warnings.push("Recent scans unavailable.");

    if (findingRes.ok) { setFindings(findingRes.data); okCount += 1; }
    else warnings.push("Findings summary unavailable.");

    if (targetRes.ok) { setTargets(targetRes.data); okCount += 1; }
    else warnings.push("Targets unavailable.");

    if (projectRes.ok) { setProjects(projectRes.data); okCount += 1; }
    else warnings.push("Projects unavailable.");

    if (reportRes.ok) { setReports(reportRes.data); okCount += 1; }
    else warnings.push("Reports unavailable.");

    if (logRes.ok) { setAuditLogs(logRes.data); okCount += 1; }
    else warnings.push("Activity log unavailable.");

    if (okCount === 0) {
      const firstErr = !scanRes.ok ? scanRes.err : null;
      setError(firstErr instanceof Error ? firstErr.message : "Failed to load workspace telemetry.");
      setWidgetWarnings([]);
    } else {
      setWidgetWarnings(warnings);
      setLastUpdatedAt(new Date().toISOString());
      hasLoadedRef.current = true;
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeScan = findActiveScan(scans);
  const activeScanId = activeScan?.id ?? null;

  useEffect(() => {
    if (!activeScanId) {
      setActiveStatus(null);
      setActiveEngines([]);
      return;
    }

    let cancelled = false;

    async function pollActiveScan() {
      try {
        const [statusRes, engineRes] = await Promise.allSettled([
          apiJson<ScanStatusSnapshot>(`/api/v1/scans/${activeScanId}/status`),
          apiJson<unknown>(`/api/v1/scans/${activeScanId}/engines`),
        ]);
        if (cancelled) return;
        if (statusRes.status === "fulfilled") {
          setActiveStatus(statusRes.value);
        }
        if (engineRes.status === "fulfilled") {
          setActiveEngines(normalizeList<EngineJobItem>(engineRes.value));
        }
      } catch {
        // Transient live-poll errors leave the last snapshot visible until next tick.
      }
    }

    void pollActiveScan();
    const timer = window.setInterval(() => {
      void pollActiveScan();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeScanId]);

  void settleEndpoint;

  return {
    scans,
    findings,
    targets,
    projects,
    reports,
    auditLogs,
    activeScan,
    activeStatus,
    activeEngines,
    loading,
    refreshing,
    lastUpdatedAt,
    error,
    widgetWarnings,
    refresh: loadWorkspace,
  };
}
