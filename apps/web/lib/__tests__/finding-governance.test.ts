import { describe, test, expect } from "@jest/globals";
import {
  canSelectResolvedDirectly,
  validateManualResolutionInput,
  WORKFLOW_STATUS_OPTIONS,
} from "../finding-governance";

describe("finding governance rules", () => {
  test("never allows direct Resolved solely because verification is not_reproducible", () => {
    expect(canSelectResolvedDirectly("not_reproducible", [])).toBe(false);
    expect(canSelectResolvedDirectly("not_reproducible", [], false)).toBe(false);
  });

  test("locks direct Resolved for confirmed/likely/potential without a verified retest", () => {
    expect(canSelectResolvedDirectly("confirmed", [])).toBe(false);
    expect(canSelectResolvedDirectly("likely", [])).toBe(false);
    expect(canSelectResolvedDirectly("potential", [])).toBe(false);
    expect(canSelectResolvedDirectly("not_tested", [])).toBe(false);
  });

  test("allows Resolved only when a compatible retest passed or verified fix", () => {
    expect(canSelectResolvedDirectly("confirmed", [], true)).toBe(true);
    expect(
      canSelectResolvedDirectly("not_reproducible", [
        { old_status: "fixed_pending_verification", new_status: "resolved", rationale: "Retest passed on build #42" },
      ])
    ).toBe(true);
    expect(
      canSelectResolvedDirectly("confirmed", [
        { old_status: "fixed_pending_verification", new_status: "fixed_pending_verification", rationale: "Retest verified fixed" },
      ])
    ).toBe(true);
  });

  test("validates mandatory rationale and actor for manual resolution", () => {
    expect(validateManualResolutionInput({ rationale: "", actor: "sec-lead" }).ok).toBe(false);
    expect(validateManualResolutionInput({ rationale: "Patched header in PR #12", actor: "" }).ok).toBe(false);
    expect(
      validateManualResolutionInput({
        rationale: "Verified fix deployed to production origin.",
        actor: "analyst@veridian.dev",
        gitLink: "https://github.com/veridian/checkout/pull/88",
      }).ok
    ).toBe(true);
  });

  test("exposes all canonical FastAPI workflow states", () => {
    const values = WORKFLOW_STATUS_OPTIONS.map((o) => o.value);
    expect(values).toEqual([
      "new",
      "triaged",
      "accepted",
      "in_progress",
      "fixed_pending_verification",
      "resolved",
      "accepted_risk",
      "false_positive",
      "reopened",
    ]);
  });
});
