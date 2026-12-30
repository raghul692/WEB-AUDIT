import React from "react";
import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { ScanPipelineStepper } from "../components/scan-pipeline-stepper";
import {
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
    expect(formatTelemetryEventLabel("scan.validating")).toBe("SSRF & scope guardrails validated");
    expect(formatTelemetryEventLabel("scan.discovering")).toBe("Same-origin route discovery started");
    expect(formatTelemetryEventLabel("engine.custom_probe")).toBe("Engine custom probe");
  });
});

describe("ScanPipelineStepper", () => {
  it("highlights the active stage and displays live discovery telemetry", () => {
    render(
      <ScanPipelineStepper
        state="discovering"
        assetsDiscovered={4}
        enginesCompleted={0}
        enginesTotal={15}
      />
    );

    expect(screen.getByText("Crawler")).toBeTruthy();
    expect(screen.getByText(/Discovering same-origin pages/i)).toBeTruthy();
    expect(screen.getByText(/0\/15 engines finished/i)).toBeTruthy();
    const activeNode = screen.getByTestId("pipeline-stage-discovering");
    expect(activeNode.getAttribute("aria-current")).toBe("step");
  });

  it("marks all stages completed when scan reaches completed state", () => {
    render(
      <ScanPipelineStepper
        state="completed"
        assetsDiscovered={25}
        enginesCompleted={15}
        enginesTotal={15}
      />
    );

    const completeNode = screen.getByTestId("pipeline-stage-completed");
    expect(completeNode.getAttribute("data-status")).toBe("done");
  });
});
