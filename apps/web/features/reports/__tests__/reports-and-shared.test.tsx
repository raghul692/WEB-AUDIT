import React from "react";
import { afterAll, beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();
let mockToken = "demo";

jest.mock("next/navigation", () => ({
  useParams: () => ({ token: mockToken }),
  useRouter: () => ({ push: jestGlobals.fn(), replace: jestGlobals.fn() }),
  usePathname: () => `/shared/${mockToken}`,
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
  apiRequest: jestGlobals.fn(),
  apiUrl: (path: string) => `http://localhost:8000${path}`,
}));

import DashboardReportsPage from "@/app/(dashboard)/dashboard/reports/page";
import SharedReportPage from "@/app/shared/[token]/page";

const REPORTS_RES = {
  items: [
    {
      id: "rep-11112222",
      scan_run_id: "run-99998888",
      version: 2,
      format: "pdf",
      status: "ready",
      sha256: "abcdef1234567890abcdef1234567890",
      generated_at: "2026-12-28T10:00:00.000Z",
    },
    {
      id: "rep-33334444",
      scan_run_id: "run-77776666",
      version: 1,
      format: "pdf",
      status: "generating",
      sha256: null,
      generated_at: "2026-12-29T10:00:00.000Z",
    },
  ],
};

function resolvedParams(token: string): Promise<{ token: string }> {
  const promise = Promise.resolve({ token }) as Promise<{ token: string }> & {
    status: string;
    value: { token: string };
  };
  promise.status = "fulfilled";
  promise.value = { token };
  return promise;
}

describe("Reports ledger and external shared dossier", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockApiJson.mockReset();
    mockToken = "demo";
    global.fetch = jestGlobals.fn() as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it("renders DirectorySkeleton, MetricStrip, CryptographicSealAsset, Refresh, and opens share modal on /dashboard/reports", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/reports")) return REPORTS_RES;
      return { items: [] };
    });

    render(<DashboardReportsPage />);
    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText(/rep-1111/i)).toBeTruthy();
    });

    expect(screen.getByLabelText(/Report ledger metrics/i)).toBeTruthy();
    expect(screen.getByLabelText(/Cryptographic integrity seal/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: /Create Guest Share Link/i })[0]);
    expect(screen.getByText(/Create external guest share link/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    await waitFor(() => {
      expect(mockApiJson).toHaveBeenCalledTimes(2);
    });
  });

  it("renders frosted passphrase gate and cryptographic seal on /shared/demo, plus HTTP 410 revoked error state", async () => {
    const fetchMock = global.fetch as jestGlobals.MockedFunction<typeof fetch>;
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok" }),
    } as unknown as Response);

    const { rerender } = render(<SharedReportPage params={resolvedParams("demo")} />);
    expect(screen.getByText(/Independent Posture/i)).toBeTruthy();
    expect(screen.getByLabelText(/Cryptographic integrity seal/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Passphrase Gate/i }));
    const gateCard = screen.getByTestId("shared-passphrase-gate");
    expect(gateCard.className).toContain("glass-instrument");

    mockToken = "revoked-tok";
    fetchMock.mockResolvedValue({
      ok: false,
      status: 410,
      json: async () => ({ detail: "This share link has expired or been revoked." }),
    } as unknown as Response);

    rerender(<SharedReportPage params={resolvedParams("revoked-tok")} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/revoked|expired/i);
  });
});
