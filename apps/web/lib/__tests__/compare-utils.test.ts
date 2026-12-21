import { describe, it, expect } from "@jest/globals";
import { computeScanDelta, swapScanPair } from "@/lib/compare-utils";

describe("Scan Compare swap & compatibility guard", () => {
  it("swaps Run A and Run B cleanly and flips score delta sign", () => {
    const runA = { id: "run_a", mode: "public", scope_hash: "s1", risk_score: 82 };
    const runB = { id: "run_b", mode: "public", scope_hash: "s1", risk_score: 70 };

    const ab = computeScanDelta(runA, runB);
    expect(ab.compatible).toBe(true);
    expect(ab.scoreDelta).toBe(-12);

    const [swappedA, swappedB] = swapScanPair(runA.id, runB.id);
    expect(swappedA).toBe("run_b");
    expect(swappedB).toBe("run_a");

    const ba = computeScanDelta(runB, runA);
    expect(ba.compatible).toBe(true);
    expect(ba.scoreDelta).toBe(12);
  });

  it("suppresses score delta when scan mode or scope differs", () => {
    const publicRun = { id: "run_1", mode: "public", scope_hash: "s1", risk_score: 85 };
    const deepRun = { id: "run_2", mode: "deep", scope_hash: "s1", risk_score: 64 };

    const diffMode = computeScanDelta(publicRun, deepRun);
    expect(diffMode.compatible).toBe(false);
    expect(diffMode.scoreDelta).toBeNull();
    expect(diffMode.reason).toContain("mode");

    const scopeChanged = computeScanDelta(
      { id: "run_1", mode: "public", scope_hash: "s1", risk_score: 85 },
      { id: "run_3", mode: "public", scope_hash: "s2", risk_score: 72 }
    );
    expect(scopeChanged.compatible).toBe(false);
    expect(scopeChanged.scoreDelta).toBeNull();
  });
});
