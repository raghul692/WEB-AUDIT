import { evaluateComparability } from "./scoring";

export interface CompareRunSummary {
  readonly id: string;
  readonly mode?: string;
  readonly profile?: string | null;
  readonly scope_hash?: string | null;
  readonly formula_version?: string | null;
  readonly engine_versions?: Readonly<Record<string, string>> | null;
  readonly risk_score: number | null;
  readonly coverage_pct?: number | null;
  readonly created_at?: string;
}

export interface ScanDeltaResult {
  readonly compatible: boolean;
  readonly scoreDelta: number | null;
  readonly reason?: string;
  readonly warnings: readonly string[];
}

export function swapScanPair(runAId: string, runBId: string): [string, string] {
  return [runBId, runAId];
}

export function computeScanDelta(
  runA: CompareRunSummary | undefined,
  runB: CompareRunSummary | undefined
): ScanDeltaResult {
  if (!runA || !runB) {
    return {
      compatible: false,
      scoreDelta: null,
      reason: "Select two scan runs to compare.",
      warnings: [],
    };
  }

  const check = evaluateComparability(runA, runB);
  if (!check.comparable) {
    return {
      compatible: false,
      scoreDelta: null,
      reason: `Not directly comparable: ${check.warnings[0]}`,
      warnings: check.warnings,
    };
  }

  if (typeof runA.risk_score !== "number" || typeof runB.risk_score !== "number") {
    return {
      compatible: true,
      scoreDelta: null,
      reason: "One or both runs have no numeric score.",
      warnings: [],
    };
  }

  return {
    compatible: true,
    scoreDelta: Number((runB.risk_score - runA.risk_score).toFixed(1)),
    warnings: [],
  };
}
