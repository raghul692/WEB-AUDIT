export interface ProjectRecord {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description?: string;
  readonly status: string;
  readonly created_at: string;
}

export interface ProjectTargetRecord {
  readonly id: string;
  readonly project_id: string;
  readonly domain: string;
  readonly verified: boolean;
}

export interface ProjectScanRecord {
  readonly id: string;
  readonly project_id?: string;
  readonly target_id: string;
  readonly state: string;
  readonly risk_score: number | null;
  readonly coverage_pct: number | null;
  readonly created_at: string;
}

export interface EnrichedProject extends ProjectRecord {
  readonly targetCount: number;
  readonly verifiedTargetCount: number;
  readonly primaryDomain: string | null;
  readonly scanCount: number;
  readonly latestPosture: number | null;
  readonly latestCoverage: number | null;
}

export interface PortfolioMetrics {
  readonly totalProjects: number;
  readonly activeProjects: number;
  readonly verifiedTargets: number;
  readonly totalTargets: number;
  readonly meanPosture: number | null;
}

function average(nums: readonly number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((acc, n) => acc + n, 0) / nums.length;
}

export function enrichProjectsPortfolio(
  projects: readonly ProjectRecord[],
  targets: readonly ProjectTargetRecord[],
  scans: readonly ProjectScanRecord[]
): EnrichedProject[] {
  return projects.map((project) => {
    const projTargets = targets.filter((t) => t.project_id === project.id);
    const targetIds = new Set(projTargets.map((t) => t.id));
    const projScans = scans.filter(
      (s) => s.project_id === project.id || targetIds.has(s.target_id)
    );
    const latestScored = projScans.find((s) => typeof s.risk_score === "number");
    const latestCovered = projScans.find((s) => typeof s.coverage_pct === "number");

    return {
      ...project,
      targetCount: projTargets.length,
      verifiedTargetCount: projTargets.filter((t) => t.verified).length,
      primaryDomain: projTargets[0]?.domain ?? null,
      scanCount: projScans.length,
      latestPosture: latestScored?.risk_score ?? null,
      latestCoverage: latestCovered?.coverage_pct ?? null,
    };
  });
}

export function computePortfolioMetrics(
  enriched: readonly EnrichedProject[],
  targets: readonly ProjectTargetRecord[]
): PortfolioMetrics {
  const postureValues = enriched
    .map((p) => p.latestPosture)
    .filter((v): v is number => typeof v === "number");

  return {
    totalProjects: enriched.length,
    activeProjects: enriched.filter((p) => p.status.toLowerCase() !== "archived").length,
    verifiedTargets: targets.filter((t) => t.verified).length,
    totalTargets: targets.length,
    meanPosture: average(postureValues),
  };
}
