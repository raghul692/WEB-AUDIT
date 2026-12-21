import { describe, expect, test } from "@jest/globals";
import {
  CATEGORY_WEIGHTS,
  computeCoverage,
  computeCoverageFromCounts,
  evaluateComparability,
  isInsufficientEvidence,
} from "../scoring";
import { computeScanDelta } from "../compare-utils";

describe("scoring and coverage honesty math", () => {
  test("proposed category weights sum to exactly 100%", () => {
    const total = CATEGORY_WEIGHTS.reduce((sum, cat) => sum + cat.weightPct, 0);
    expect(total).toBe(100);
  });

  test("computeCoverage excludes only not_applicable from denominator", () => {
    const res = computeCoverage([
      { status: "passed" },
      { status: "failed" },
      { status: "not_tested" },
      { status: "skipped" },
      { status: "not_applicable" },
    ]);
    expect(res.completedApplicable).toBe(2);
    expect(res.plannedApplicable).toBe(4);
    expect(res.notApplicable).toBe(1);
    expect(res.notTested).toBe(1);
    expect(res.skipped).toBe(1);
    expect(res.percent).toBe(50);
    expect(res.label).toBe("50.0%");
    expect(res.isPartial).toBe(true);
  });

  test("computeCoverage returns N/A when denominator is zero", () => {
    const empty = computeCoverage([]);
    expect(empty.percent).toBeNull();
    expect(empty.label).toBe("N/A");

    const allNa = computeCoverage([{ status: "not_applicable" }]);
    expect(allNa.percent).toBeNull();
    expect(allNa.label).toBe("N/A");
    expect(allNa.isPartial).toBe(false);
  });

  test("computeCoverageFromCounts clamps completed <= planned", () => {
    expect(computeCoverageFromCounts(0, 0).label).toBe("N/A");
    expect(computeCoverageFromCounts(12, 10).percent).toBe(100);
  });

  test("isInsufficientEvidence flags thin categories", () => {
    expect(isInsufficientEvidence(1, 3)).toBe(true);
    expect(isInsufficientEvidence(3, 3)).toBe(false);
  });

  test("evaluateComparability flags mode, profile, scope, formula, and engine version drift", () => {
    const same = evaluateComparability(
      { mode: "public", profile: "std", scope_hash: "a", formula_version: "1.0.0", engine_versions: { tls: "1.0" } },
      { mode: "public", profile: "std", scope_hash: "a", formula_version: "1.0.0", engine_versions: { tls: "1.0" } }
    );
    expect(same.comparable).toBe(true);

    const diff = evaluateComparability(
      { mode: "public", profile: "std", scope_hash: "a", formula_version: "1.0.0", engine_versions: { tls: "1.0" } },
      { mode: "deep", profile: "full", scope_hash: "b", formula_version: "1.1.0", engine_versions: { tls: "2.0" } }
    );
    expect(diff.comparable).toBe(false);
    expect(diff.warnings.length).toBeGreaterThanOrEqual(4);

    const delta = computeScanDelta(
      { id: "1", formula_version: "1.0.0", risk_score: 70 },
      { id: "2", formula_version: "1.1.0", risk_score: 85 }
    );
    expect(delta.compatible).toBe(false);
    expect(delta.scoreDelta).toBeNull();
  });
});
