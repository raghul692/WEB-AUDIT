import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import ScansHistoryPage from "@/app/(dashboard)/dashboard/scans/page";
import ScanSetupPage from "@/app/(dashboard)/dashboard/scan-setup/page";

const SCANS_RES = {
  items: [
    {
      id: "scan-live-1",
      target_id: "t-1",
      mode: "public",
      state: "scanning",
      coverage_pct: null,
      risk_score: null,
      formula_version: "1.0.0",
      created_at: "2026-12-30T10:00:00.000Z",
    },
    {
      id: "scan-done-2",
      target_id: "t-1",
      mode: "public",
      state: "completed",
      coverage_pct: 86,
      risk_score: 79,
      formula_version: "1.0.0",
      created_at: "2026-12-28T10:00:00.000Z",
    },
  ],
};

describe("Scans & Scan Setup redesign", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
    mockPush.mockReset();
  });

  it("shows DirectorySkeleton while loading scans, then renders KPI strip and pipeline rails", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.includes("/targets")) {
        return { items: [{ id: "t-1", domain: "shop.example.com", verified: true }] };
      }
      return SCANS_RES;
    });

    render(<ScansHistoryPage />);
    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getAllByText(/shop\.example\.com/i).length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText("79 / 100").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("86%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByLabelText(/Pipeline stage:/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("tab", { name: /Completed/i }));
    expect(screen.queryByText(/scan-live/i)).toBeNull();
  });

  it("keeps ScanSetupPage consent unchecked by default inside launch rail", async () => {
    mockApiJson.mockResolvedValue({
      items: [{ id: "t-1", project_id: "p-1", domain: "shop.example.com", url: "https://shop.example.com", verified: true }],
    });

    render(<ScanSetupPage />);
    const checkbox = (await screen.findByRole("checkbox", {
      name: /confirm this target is authorized/i,
    })) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(screen.getByRole("button", { name: /Start scan/i })).toBeTruthy();
  });
});
