export type ScoreCategoryKey =
  | "security"
  | "reliability"
  | "performance"
  | "accessibility"
  | "seo"
  | "frontend_ux"
  | "api"
  | "privacy_infra";

export interface CategoryWeight {
  readonly key: ScoreCategoryKey;
  readonly label: string;
  readonly weightPct: number;
  readonly minChecksForScore: number;
  readonly description: string;
}

export const CURRENT_FORMULA_VERSION = "1.0.0";

/**
 * Category weighting across security, reliability, performance, accessibility, SEO, UX, API, and privacy.
 * Sum equals exactly 100%. Kept explicit and separate from Check Coverage.
 */
export const CATEGORY_WEIGHTS: readonly CategoryWeight[] = [
  {
    key: "security",
    label: "Security",
    weightPct: 30,
    minChecksForScore: 3,
    description: "Headers, TLS, auth/session boundaries, CORS, template checks, DB access metadata.",
  },
  {
    key: "reliability",
    label: "Reliability",
    weightPct: 15,
    minChecksForScore: 2,
    description: "Broken links, redirect chains, custom 404, synthetic form error handling.",
  },
  {
    key: "performance",
    label: "Performance",
    weightPct: 15,
    minChecksForScore: 2,
    description: "Chromium Lab Core Web Vitals (PerformanceObserver: LCP, FCP, CLS, TTFB, TBT).",
  },
  {
    key: "accessibility",
    label: "Accessibility",
    weightPct: 10,
    minChecksForScore: 2,
    description: "Automated offline axe-core checks paired with manual-review reminders.",
  },
  {
    key: "seo",
    label: "SEO & Indexability",
    weightPct: 10,
    minChecksForScore: 2,
    description: "robots.txt, X-Robots-Tag, canonicals, sitemaps, and metadata consistency.",
  },
  {
    key: "frontend_ux",
    label: "Frontend UX & Mobile",
    weightPct: 10,
    minChecksForScore: 2,
    description: "Console errors, viewport overflow, tap targets, browser matrix, content trust.",
  },
  {
    key: "api",
    label: "API Contracts",
    weightPct: 5,
    minChecksForScore: 1,
    description: "OpenAPI 3.2.1 contract checks, undocumented candidates, seeded object-level tests.",
  },
  {
    key: "privacy_infra",
    label: "Privacy & Infra",
    weightPct: 5,
    minChecksForScore: 2,
    description: "Cookies, consent, third-party trackers, DNS/CAA, HSTS, IaC export posture.",
  },
] as const;

export type CheckState =
  | "planned"
  | "running"
  | "passed"
  | "failed"
  | "skipped"
  | "not_applicable"
  | "not_tested";

const COMPLETED_CHECK_STATES = new Set<string>(["passed", "failed", "completed"]);

export interface CoverageInputItem {
  readonly status: string;
}

export interface CoverageResult {
  readonly completedApplicable: number;
  readonly plannedApplicable: number;
  readonly notApplicable: number;
  readonly notTested: number;
  readonly skipped: number;
  readonly failed: number;
  readonly percent: number | null;
  readonly label: string;
  readonly isPartial: boolean;
}

/**
 * Independent Coverage Equation:
 * C = 100 * N_completed,applicable / N_planned,applicable
 * Excludes ONLY `not_applicable` from the denominator.
 * `not_tested`, `skipped`, `planned`, and `running` stay in the denominator so
 * unexecuted applicable checks never artificially inflate coverage.
 * Returns `{ percent: null, label: "N/A" }` when the denominator is 0.
 */
export function computeCoverage(items: readonly CoverageInputItem[]): CoverageResult {
  let completedApplicable = 0;
  let notApplicable = 0;
  let notTested = 0;
  let skipped = 0;
  let failed = 0;

  for (const item of items) {
    const state = item.status.trim().toLowerCase();
    if (state === "not_applicable") {
      notApplicable += 1;
      continue;
    }
    if (COMPLETED_CHECK_STATES.has(state)) {
      completedApplicable += 1;
      if (state === "failed") failed += 1;
      continue;
    }
    if (state === "skipped") {
      skipped += 1;
      continue;
    }
    notTested += 1;
  }

  const plannedApplicable = items.length - notApplicable;
  if (plannedApplicable <= 0) {
    return {
      completedApplicable,
      plannedApplicable: 0,
      notApplicable,
      notTested,
      skipped,
      failed,
      percent: null,
      label: "N/A",
      isPartial: false,
    };
  }

  const rawPercent = (100 * completedApplicable) / plannedApplicable;
  const percent = Number(rawPercent.toFixed(1));
  return {
    completedApplicable,
    plannedApplicable,
    notApplicable,
    notTested,
    skipped,
    failed,
    percent,
    label: `${percent.toFixed(1)}%`,
    isPartial: completedApplicable < plannedApplicable,
  };
}

/**
 * Engine-job progress coverage used ONLY while a scan is still in flight before
 * backend rule-level `category_scores` is finalized. Never counts `failed` or
 * `not_tested` engine runs as completed checks.
 */
export function computeEngineExecutionCoverage(items: readonly CoverageInputItem[]): CoverageResult {
  let completedApplicable = 0;
  let notApplicable = 0;
  let notTested = 0;
  let skipped = 0;
  let failed = 0;

  for (const item of items) {
    const state = item.status.trim().toLowerCase();
    if (state === "not_applicable") {
      notApplicable += 1;
      continue;
    }
    if (state === "passed" || state === "completed") {
      completedApplicable += 1;
      continue;
    }
    if (state === "failed") {
      failed += 1;
      continue;
    }
    if (state === "skipped") {
      skipped += 1;
      continue;
    }
    notTested += 1;
  }

  const plannedApplicable = items.length - notApplicable;
  if (plannedApplicable <= 0) {
    return {
      completedApplicable,
      plannedApplicable: 0,
      notApplicable,
      notTested,
      skipped,
      failed,
      percent: null,
      label: "N/A",
      isPartial: false,
    };
  }

  const percent = Number(((100 * completedApplicable) / plannedApplicable).toFixed(1));
  return {
    completedApplicable,
    plannedApplicable,
    notApplicable,
    notTested,
    skipped,
    failed,
    percent,
    label: `${percent.toFixed(1)}%`,
    isPartial: completedApplicable < plannedApplicable,
  };
}

export function computeCoverageFromCounts(
  completedApplicable: number,
  plannedApplicable: number
): { percent: number | null; label: string; isPartial: boolean } {
  if (plannedApplicable <= 0) {
    return { percent: null, label: "N/A", isPartial: false };
  }
  const safeCompleted = Math.max(0, Math.min(completedApplicable, plannedApplicable));
  const percent = Number(((100 * safeCompleted) / plannedApplicable).toFixed(1));
  return {
    percent,
    label: `${percent.toFixed(1)}%`,
    isPartial: safeCompleted < plannedApplicable,
  };
}

export function isInsufficientEvidence(
  completedChecks: number,
  minChecksRequired: number
): boolean {
  return completedChecks < minChecksRequired;
}

export interface ComparabilityRun {
  readonly mode?: string | null;
  readonly profile?: string | null;
  readonly scope_hash?: string | null;
  readonly formula_version?: string | null;
  readonly engine_versions?: Readonly<Record<string, string>> | null;
}

export interface ComparabilityResult {
  readonly comparable: boolean;
  readonly warnings: readonly string[];
}

function diffEngineVersions(
  versionsA?: Readonly<Record<string, string>> | null,
  versionsB?: Readonly<Record<string, string>> | null
): string[] {
  if (!versionsA || !versionsB) return [];
  const keys = Array.from(new Set([...Object.keys(versionsA), ...Object.keys(versionsB)]));
  return keys.filter((key) => versionsA[key] !== versionsB[key]);
}

export function evaluateComparability(
  runA: ComparabilityRun,
  runB: ComparabilityRun
): ComparabilityResult {
  const warnings: string[] = [];

  if (runA.mode && runB.mode && runA.mode !== runB.mode) {
    warnings.push(`Scan mode differs (${runA.mode} vs ${runB.mode}).`);
  }
  if (runA.profile && runB.profile && runA.profile !== runB.profile) {
    warnings.push(`Scan profile differs (${runA.profile} vs ${runB.profile}).`);
  }
  if (runA.scope_hash && runB.scope_hash && runA.scope_hash !== runB.scope_hash) {
    warnings.push("Target scope snapshots differ between runs.");
  }
  if (
    runA.formula_version &&
    runB.formula_version &&
    runA.formula_version !== runB.formula_version
  ) {
    warnings.push(
      `Scoring formula version differs (${runA.formula_version} vs ${runB.formula_version}).`
    );
  }
  const changedEngines = diffEngineVersions(runA.engine_versions, runB.engine_versions);
  if (changedEngines.length > 0) {
    warnings.push(`Engine versions changed (${changedEngines.slice(0, 3).join(", ")}).`);
  }

  return { comparable: warnings.length === 0, warnings };
}
