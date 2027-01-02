import React from "react";
import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { ScanPipelineStepper } from "../components/scan-pipeline-stepper";
import {
  formatDurationCompact,
  formatElapsedTimer,
  formatTelemetryEventLabel,
  getProfileManifest,
  parseExclusionList,
  serializeExclusionList,
} from "../scan-profile-manifest";

describe("scan-profile-manifest helpers", () => {
  it("returns distinct engine previews for each scan profile", () => {
    const standard = getProfileManifest("public-standard");
    const passive = getProfileManifest("passive-headers");
    const deep = getProfileManifest("deep-authorized");

    expect(standard.includedEngines.length).toBeGreaterThan(passive.includedEngines.length);
    expect(deep.mode).toBe("deep");
    expect(deep.includedEngines).toContain("Database RLS & Access");
  });

  it("parses and serializes comma-separated exclusion paths cleanly without duplicates", () => {
    const parsed = parseExclusionList(" /admin/* , /logout, /admin/* , ");
    expect(parsed).toEqual(["/admin/*", "/logout"]);
    expect(serializeExclusionList([...parsed, "/api/internal/*"])).toBe(
      "/admin/*, /logout, /api/internal/*"
    );
  });

  it("formats raw backend telemetry event names into human-readable labels", () => {
    expect(formatTelemetryEventLabel("scan.validating")).toBe(
      "Target validated & SSRF checks passed"
    );
    expect(formatTelemetryEventLabel("scan.discovering")).toBe(
      "Crawler started on same-origin scope"
    );
    expect(formatTelemetryEventLabel("engine.custom_probe")).toBe("Engine custom probe");
  });

  it("formats elapsed timers and compact durations accurately", () => {
    expect(formatElapsedTimer(42)).toBe("00:42");
    expect(formatElapsedTimer(3665)).toBe("01:01:05");
    expect(formatDurationCompact(49800)).toBe("49.8s");
    expect(formatDurationCompact(420)).toBe("420ms");
  });
});

describe("ScanPipelineStepper (slim progress strip)", () => {
  it("renders indeterminate discovery progress without hardcoded engine counts", () => {
    render(
      <ScanPipelineStepper
        state="discovering"
        assetsDiscovered={4}
        enginesCompleted={0}
        enginesTotal={0}
      />
    );

    expect(screen.getByText(/Discovering same-origin pages/i)).toBeTruthy();
    expect(screen.getByText(/4 pages discovered/i)).toBeTruthy();
    expect(screen.queryByText(/\/ 15/i)).toBeNull();
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.getByTestId("pipeline-stage-discovering").getAttribute("aria-current")).toBe(
      "step"
    );
  });

  it("renders determinate engine progress with dynamic backend totals", () => {
    render(
      <ScanPipelineStepper
        state="scanning"
        assetsDiscovered={12}
        enginesCompleted={6}
        enginesTotal={14}
        activeEngine="accessibility"
      />
    );

    expect(screen.getByText(/Running Accessibility/i)).toBeTruthy();
    expect(screen.getByText(/12 pages discovered/i)).toBeTruthy();
    expect(screen.getByText(/6 \/ 14 engines complete/i)).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("43");
  });

  it("collapses into a compact completion summary when scan reaches completed state", () => {
    render(
      <ScanPipelineStepper
        state="completed"
        assetsDiscovered={25}
        enginesCompleted={14}
        enginesTotal={14}
        durationMs={49800}
        completedApplicable={14}
        plannedApplicable={14}
        formulaVersion="1.0.0"
      />
    );

    const summary = screen.getByTestId("pipeline-stage-completed");
    expect(summary.getAttribute("data-status")).toBe("done");
    expect(screen.getByText(/Completed in 49.8s/i)).toBeTruthy();
    expect(screen.getByText(/25 assets/i)).toBeTruthy();
    expect(screen.getByText(/14\/14 applicable checks/i)).toBeTruthy();
    expect(screen.getByText(/Formula v1\.0\.0/i)).toBeTruthy();
  });
});
