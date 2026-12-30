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

import GlobalTargetsPage from "@/app/(dashboard)/dashboard/targets/page";

const TARGETS_RES = {
  items: [
    {
      id: "t-1",
      project_id: "p-1",
      domain: "app.example.com",
      url: "https://app.example.com",
      environment: "production",
      verified: true,
      verification_method: "dns_txt",
    },
    {
      id: "t-2",
      project_id: "p-1",
      domain: "staging.example.com",
      url: "https://staging.example.com",
      environment: "staging",
      verified: false,
      verification_method: null,
    },
  ],
};

describe("Targets directory redesign", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
  });

  it("shows DirectorySkeleton first, then renders topology asset, metrics, and filter tabs", async () => {
    mockApiJson.mockResolvedValue(TARGETS_RES);
    render(<GlobalTargetsPage />);

    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getAllByText("app.example.com").length).toBeGreaterThan(0);
    });

    expect(screen.getByLabelText(/Domain ownership verification topology/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Pending/i }));
    expect(screen.queryByText("app.example.com")).toBeNull();
    expect(screen.getAllByText("staging.example.com").length).toBeGreaterThan(0);
  });

  it("retries failed targets fetch cleanly", async () => {
    mockApiJson.mockRejectedValueOnce(new Error("Targets API fault"));
    render(<GlobalTargetsPage />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    mockApiJson.mockResolvedValueOnce(TARGETS_RES);
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect((await screen.findAllByText("app.example.com")).length).toBeGreaterThan(0);
  });
});
