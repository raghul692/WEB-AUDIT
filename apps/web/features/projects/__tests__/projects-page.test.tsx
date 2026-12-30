import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import DashboardProjectsPage from "@/app/(dashboard)/dashboard/projects/page";

const PROJECTS_RES = {
  items: [
    {
      id: "proj-1",
      name: "Storefront Web",
      slug: "storefront-web",
      description: "Main commerce origin",
      status: "active",
      created_at: "2026-12-20T10:00:00.000Z",
    },
    {
      id: "proj-2",
      name: "Legacy Microsite",
      slug: "legacy-microsite",
      description: "Archived campaign domain",
      status: "archived",
      created_at: "2026-12-10T10:00:00.000Z",
    },
  ],
};

const TARGETS_RES = {
  items: [
    { id: "t-1", project_id: "proj-1", domain: "shop.example.com", verified: true },
    { id: "t-2", project_id: "proj-1", domain: "api.example.com", verified: false },
  ],
};

const SCANS_RES = {
  items: [
    {
      id: "s-1",
      project_id: "proj-1",
      target_id: "t-1",
      state: "completed",
      risk_score: 84,
      coverage_pct: 88,
      created_at: "2026-12-28T10:00:00.000Z",
    },
  ],
};

describe("Projects directory redesign", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
  });

  it("shows DirectorySkeleton while loading, then renders portfolio KPIs and grid/table switch", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/projects")) return PROJECTS_RES;
      if (url.startsWith("/api/v1/targets")) return TARGETS_RES;
      if (url.startsWith("/api/v1/scans")) return SCANS_RES;
      return { items: [] };
    });

    render(<DashboardProjectsPage />);
    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Storefront Web")).toBeTruthy();
    });

    expect(screen.getAllByText("84 / 100").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("88%")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Table/i }));
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("surfaces error banner and retries cleanly on click", async () => {
    mockApiJson.mockRejectedValueOnce(new Error("Projects backend unavailable"));
    render(<DashboardProjectsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Projects backend unavailable/i);

    mockApiJson.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/projects")) return PROJECTS_RES;
      return { items: [] };
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(await screen.findByText("Storefront Web")).toBeTruthy();
  });
});
