import React from "react";
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { PageHeader } from "../page-header";
import { MetricStrip } from "../metric-strip";
import {
  CryptographicSealAsset,
  DomainTopologyAsset,
  ScanStageRailAsset,
} from "../instrument-assets";
import { DirectorySkeleton, DossierSkeleton, WorkbenchSplitSkeleton } from "../skeleton";

describe("instrument shared primitives", () => {
  it("renders PageHeader with sync timestamp, refresh callback, and actions", () => {
    const onRefresh = jest.fn();
    render(
      <PageHeader
        title="Projects"
        subtitle="Portfolio governance and target posture."
        badge="Workspace"
        syncedAt="2026-12-30T10:15:00.000Z"
        onRefresh={onRefresh}
        actions={<button type="button">Add project</button>}
      />
    );

    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeTruthy();
    expect(screen.getByText("Workspace")).toBeTruthy();
    expect(screen.getByText(/Synced/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Add project" })).toBeTruthy();
  });

  it("renders MetricStrip tiles with progress bars and tabular values", () => {
    render(
      <MetricStrip
        ariaLabel="Portfolio summary"
        columns={3}
        items={[
          { label: "Total Projects", value: "4", hint: "Across workspace" },
          { label: "Mean Posture", value: "82 / 100", tone: "accent", progressPct: 82 },
          { label: "Verified Origins", value: "3 / 4", tone: "verified", progressPct: 75 },
        ]}
      />
    );

    expect(screen.getByText("82 / 100")).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("renders bespoke vector SVG assets and layout-matched skeletons", () => {
    render(
      <div>
        <DomainTopologyAsset verifiedCount={2} totalCount={5} />
        <CryptographicSealAsset digest="9b8f3e210a123456" status="ready" />
        <ScanStageRailAsset state="scanning" />
        <DirectorySkeleton />
        <WorkbenchSplitSkeleton />
        <DossierSkeleton />
      </div>
    );

    expect(screen.getByLabelText(/Domain ownership verification topology/i)).toBeTruthy();
    expect(screen.getByText(/9b8f3e210a12/i)).toBeTruthy();
    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();
    expect(screen.getByLabelText(/Loading workbench/i)).toBeTruthy();
    expect(screen.getByLabelText(/Loading dossier/i)).toBeTruthy();
  });
});
