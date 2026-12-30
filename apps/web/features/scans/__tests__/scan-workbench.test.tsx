import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();
const mockApiRequest = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<Response>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jestGlobals.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: "4ebb9b88-1234-4567-89ab-cdef01234567" }),
  usePathname: () => "/dashboard/scan/4ebb9b88-1234-4567-89ab-cdef01234567",
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
  apiRequest: (url: string, ...args: unknown[]) => mockApiRequest(url, ...args),
}));

import ScanSetupPage from "@/app/(dashboard)/dashboard/scan-setup/page";
import ScanDetailPage from "@/app/(dashboard)/dashboard/scan/[id]/page";

describe("Redesigned ScanSetupPage", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
    mockPush.mockReset();
    mockApiJson.mockResolvedValue({
      items: [
        {
          id: "t-1",
          project_id: "p-1",
          domain: "omniedu-drab.vercel.app",
          url: "https://omniedu-drab.vercel.app",
          verified: false,
        },
      ],
    });
  });

  it("updates live engine manifest preview on profile selection and manages exclusion chips", async () => {
    render(<ScanSetupPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/omniedu-drab\.vercel\.app/i).length).toBeGreaterThan(0);
    });

    const launchBtn = screen.getByRole("button", { name: /Launch Audit Scan/i }) as HTMLButtonElement;
    expect(launchBtn.disabled).toBe(true);

    // Switch profile to Passive Headers & TLS
    fireEvent.click(screen.getByRole("button", { name: /Passive Headers & TLS/i }));
    expect(screen.getAllByText(/4 passive engines/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/CSP Policy/i)).toBeTruthy();

    // Add exclusion chip
    const exclInput = screen.getByPlaceholderText(/Add path pattern/i);
    fireEvent.change(exclInput, { target: { value: "/internal/*" } });
    fireEvent.click(screen.getByRole("button", { name: /Add path/i }));
    expect(screen.getByText("/internal/*")).toBeTruthy();

    // Authorization checkbox enables launch
    const authCheckbox = screen.getByRole("checkbox", {
      name: /confirm this target is authorized/i,
    }) as HTMLInputElement;
    expect(authCheckbox.checked).toBe(false);
    fireEvent.click(authCheckbox);
    expect(launchBtn.disabled).toBe(false);
  });
});

describe("Redesigned ScanDetailPage", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
  });

  it("renders connected pipeline stepper, pending engine queue preview, and human-readable telemetry during discovering", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.includes("/status")) {
        return {
          id: "4ebb9b88-1234-4567-89ab-cdef01234567",
          state: "discovering",
          coverage_pct: null,
          risk_score: null,
          formula_version: "1.0.0",
          assets_discovered: 0,
          engines_completed: 0,
          engines_total: 15,
        };
      }
      if (url.includes("/events")) {
        return {
          items: [
            { id: "e-1", event_type: "scan.validating", created_at: "2026-12-30T13:52:00.000Z" },
            { id: "e-2", event_type: "scan.discovering", created_at: "2026-12-30T13:52:05.000Z" },
          ],
        };
      }
      return { items: [] };
    });

    render(<ScanDetailPage />);

    await waitFor(() => {
      expect(screen.getByText(/SSRF & scope guardrails validated/i)).toBeTruthy();
    });

    expect(screen.getByText(/Same-origin route discovery started/i)).toBeTruthy();
    expect(screen.getByText(/Orchestrator dispatch queue/i)).toBeTruthy();
    expect(screen.getByTestId("pipeline-stage-discovering").getAttribute("aria-current")).toBe(
      "step"
    );
  });

  it("renders scored Posture Index, Check Coverage, and engine cards on completed state", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.includes("/status")) {
        return {
          id: "4ebb9b88-1234-4567-89ab-cdef01234567",
          state: "completed",
          coverage_pct: 92.5,
          risk_score: 84,
          formula_version: "1.0.0",
          assets_discovered: 25,
          engines_completed: 15,
          engines_total: 15,
          category_scores: {
            completed_applicable: 37,
            planned_applicable: 40,
            coverage_pct: 92.5,
          },
        };
      }
      if (url.includes("/engines")) {
        return {
          items: [
            { id: "eng-1", engine: "http_headers", engine_version: "1.2", state: "completed" },
          ],
        };
      }
      return { items: [] };
    });

    render(<ScanDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("84")).toBeTruthy();
    });

    expect(screen.getByText("92.5%")).toBeTruthy();
    expect(screen.getByText(/HTTP Security Headers/i)).toBeTruthy();
    expect(screen.getByTestId("pipeline-stage-completed").getAttribute("data-status")).toBe("done");
  });
});
