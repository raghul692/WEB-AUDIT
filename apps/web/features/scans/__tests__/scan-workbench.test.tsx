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
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/auth/me")) {
        return { scan_deep_enabled: false };
      }
      return {
        items: [
          {
            id: "t-1",
            project_id: "p-1",
            domain: "omniedu-drab.vercel.app",
            url: "https://omniedu-drab.vercel.app",
            verified: false,
          },
        ],
      };
    });
  });

  it("supports Enter URL, custom Saved targets combobox, collapsible crawl controls, and honest disabled Deep Audit", async () => {
    const { container } = render(<ScanSetupPage />);

    // Enter URL mode is active by default with no raw <select>
    expect(container.querySelector("select")).toBeNull();
    expect(screen.getByPlaceholderText("example.com")).toBeTruthy();

    // Deep Audit is honestly disabled when SCAN_DEEP_ENABLED=false
    const deepRadio = screen.getByRole("radio", { name: /Deep Authorized Audit/i }) as HTMLButtonElement;
    expect(deepRadio.disabled).toBe(true);
    expect(screen.getByText(/Disabled in this instance/i)).toBeTruthy();

    // Switch to Saved targets combobox
    fireEvent.click(screen.getByRole("button", { name: /Saved targets/i }));
    await waitFor(() => {
      expect(screen.getByRole("combobox").textContent).toMatch(/omniedu-drab\.vercel\.app/i);
    });

    // Expand Crawl & scope controls and customize max pages + exclusion chip
    fireEvent.click(screen.getByRole("button", { name: /Customize/i }));
    fireEvent.click(screen.getByRole("radio", { name: "50" }));
    const exclInput = screen.getByPlaceholderText(/Add path pattern/i);
    fireEvent.change(exclInput, { target: { value: "/internal/*" } });
    fireEvent.click(screen.getByRole("button", { name: /Add path/i }));
    expect(screen.getByText("/internal/*")).toBeTruthy();

    // Switch profile and confirm authorization enables Start scan
    const startBtn = screen.getByRole("button", { name: /Start scan/i }) as HTMLButtonElement;
    expect(startBtn.disabled).toBe(true);

    fireEvent.click(screen.getByRole("radio", { name: /Passive Headers & TLS/i }));
    expect(screen.getByText("CSP Policy")).toBeTruthy();

    const authCheckbox = screen.getByRole("checkbox", {
      name: /confirm this target is authorized/i,
    }) as HTMLInputElement;
    fireEvent.click(authCheckbox);
    expect(startBtn.disabled).toBe(false);
  });

  it("surfaces synchronous backend 422 SSRF errors verbatim beneath the URL input", async () => {
    mockApiJson.mockImplementation(async (url: string, init?: unknown) => {
      if (url.includes("/api/v1/auth/me")) {
        return { scan_deep_enabled: false };
      }
      if (url.includes("/api/v1/scans/quick-start")) {
        throw new Error("SSRF blocked: private or loopback IP addresses are not permitted.");
      }
      return { items: [] };
    });

    render(<ScanSetupPage />);

    const urlInput = screen.getByPlaceholderText("example.com");
    fireEvent.change(urlInput, { target: { value: "http://127.0.0.1:8000" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /confirm this target is authorized/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start scan/i }));

    await waitFor(() => {
      expect(
        screen.getAllByText(/SSRF blocked: private or loopback IP addresses are not permitted\./i)
          .length
      ).toBeGreaterThanOrEqual(1);
    });
  });
});

describe("Redesigned ScanDetailPage", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
  });

  it("renders domain-first header, slim progress strip, queued engine rows, and readable timeline during discovery", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url === "/api/v1/scans/4ebb9b88-1234-4567-89ab-cdef01234567") {
        return {
          id: "4ebb9b88-1234-4567-89ab-cdef01234567",
          target_id: "target-1",
          mode: "public",
          started_at: "2026-12-30T13:52:00.000Z",
        };
      }
      if (url === "/api/v1/targets/target-1") {
        return {
          id: "target-1",
          domain: "lakshysareedraping.vercel.app",
          url: "https://lakshysareedraping.vercel.app",
          verified: false,
        };
      }
      if (url.includes("/status")) {
        return {
          id: "4ebb9b88-1234-4567-89ab-cdef01234567",
          state: "discovering",
          coverage_pct: null,
          risk_score: null,
          formula_version: "1.0.0",
          assets_discovered: 3,
          engines_completed: 0,
          engines_total: 0,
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
      expect(
        screen.getByRole("heading", { level: 1, name: /lakshysareedraping\.vercel\.app/i })
      ).toBeTruthy();
    });

    expect(screen.getByText(/Target validated & SSRF checks passed/i)).toBeTruthy();
    expect(screen.getByText(/Crawler started on same-origin scope/i)).toBeTruthy();
    expect(screen.getByText(/Awaiting discovery completion/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /PDF ready when complete/i })).toHaveProperty(
      "disabled",
      true
    );
    expect(screen.getByTestId("pipeline-stage-discovering").getAttribute("aria-current")).toBe(
      "step"
    );
  });

  it("falls back gracefully to run ID if target lookup fails and renders completed engine outcomes accurately", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url === "/api/v1/scans/4ebb9b88-1234-4567-89ab-cdef01234567") {
        throw new Error("Run metadata unavailable");
      }
      if (url.includes("/status")) {
        return {
          id: "4ebb9b88-1234-4567-89ab-cdef01234567",
          state: "completed",
          coverage_pct: 92.5,
          risk_score: 84,
          formula_version: "1.0.0",
          assets_discovered: 25,
          engines_completed: 14,
          engines_total: 14,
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
            {
              id: "eng-1",
              engine: "http_headers",
              engine_version: "1.2",
              state: "completed",
              started_at: "2026-12-30T13:52:10.000Z",
              completed_at: "2026-12-30T13:52:12.400Z",
            },
            {
              id: "eng-2",
              engine: "tls_probe",
              engine_version: "1.0",
              state: "completed",
              started_at: "2026-12-30T13:52:10.000Z",
              completed_at: "2026-12-30T13:52:11.000Z",
            },
          ],
        };
      }
      if (url.includes("/findings")) {
        return {
          total: 1,
          items: [
            {
              id: "f-1",
              rule_id: "HDR-001",
              engine: "http_headers",
              title: "Missing Content-Security-Policy header",
              severity: "medium",
              verification: "confirmed",
            },
          ],
        };
      }
      return { items: [] };
    });

    render(<ScanDetailPage />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: /Scan 4ebb9b88/i })).toBeTruthy();
    });

    expect(screen.getByText("84")).toBeTruthy();
    expect(screen.getByText("92.5%")).toBeTruthy();
    expect(screen.getByText(/HTTP Security Headers/i)).toBeTruthy();
    expect(screen.getByText(/Findings detected/i)).toBeTruthy();
    expect(screen.getByText("Passed")).toBeTruthy();
    expect(screen.getAllByText("2.4s").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Export PDF/i })).toBeTruthy();
    expect(screen.getByTestId("pipeline-stage-completed").getAttribute("data-status")).toBe("done");
  });
});
