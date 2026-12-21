import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jestGlobals.fn(), replace: jestGlobals.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import DashboardPage from "@/app/(dashboard)/dashboard/page";
import ScanSetupPage from "@/app/(dashboard)/dashboard/scan-setup/page";

describe("Explicit authorization consent defaults", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
    mockApiJson.mockResolvedValue({ items: [] });
  });

  it("leaves authorization checkbox unchecked by default on /dashboard", async () => {
    render(<DashboardPage />);
    const checkbox = (await screen.findByRole("checkbox")) as HTMLInputElement;
    await waitFor(() => expect(mockApiJson).toHaveBeenCalled());
    expect(checkbox.checked).toBe(false);
  });

  it("leaves authorization checkbox unchecked by default on /dashboard/scan-setup", async () => {
    render(<ScanSetupPage />);
    const authCheckbox = (await screen.findByRole("checkbox", {
      name: /confirm this target is authorized/i,
    })) as HTMLInputElement;
    await waitFor(() => expect(mockApiJson).toHaveBeenCalled());
    expect(authCheckbox.checked).toBe(false);
  });
});
