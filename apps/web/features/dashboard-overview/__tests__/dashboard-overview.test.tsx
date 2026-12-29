import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jestGlobals.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import DashboardPage from "@/app/(dashboard)/dashboard/page";

const NOW = new Date("2026-12-28T10:00:00.000Z").toISOString();
const PREV = new Date("2026-12-20T10:00:00.000Z").toISOString();

const MOCK_SCANS = {
  items: [
    {
      id: "scan-102",
      project_id: "proj-1",
      target_id: "tgt-1",
      mode: "public",
      state: "completed",
      coverage_pct: 84,
      risk_score: 79,
      formula_version: "1.0.0",
      category_scores: { security: 74, performance: 91 },
      created_at: NOW,
    },
    {
      id: "scan-101",
      project_id: "proj-1",
      target_id: "tgt-1",
      mode: "public",
      state: "completed",
      coverage_pct: 80,
      risk_score: 71,
      formula_version: "1.0.0",
      created_at: PREV,
    },
  ],
};

const MOCK_FINDINGS = {
  items: [
    {
      id: "find-1",
      project_id: "proj-1",
      engine: "http_headers",
      rule_id: "HDR-003",
      category: "security",
      title: "Missing Strict-Transport-Security header",
      severity: "high",
      verification: "confirmed",
      status: "new",
      affected_asset: "https://shop.example.com/",
      created_at: NOW,
    },
    {
      id: "find-2",
      project_id: "proj-1",
      engine: "axe",
      rule_id: "A11Y-001",
      category: "accessibility",
      title: "Form label contrast below 4.5:1",
      severity: "medium",
      verification: "likely",
      status: "triaged",
      affected_asset: "https://shop.example.com/checkout",
      created_at: NOW,
    },
    {
      id: "find-3",
      project_id: "proj-1",
      engine: "zap_nuclei",
      rule_id: "NUC-OPT",
      category: "security",
      title: "Optional Nuclei template checks not run",
      severity: "informational",
      verification: "not_tested",
      status: "new",
      affected_asset: "https://shop.example.com/",
      created_at: NOW,
    },
  ],
};

const MOCK_TARGETS = {
  items: [
    {
      id: "tgt-1",
      project_id: "proj-1",
      domain: "shop.example.com",
      url: "https://shop.example.com",
      verified: true,
      verification_method: "dns_txt",
    },
  ],
};

const MOCK_PROJECTS = {
  items: [{ id: "proj-1", name: "Storefront", slug: "storefront", status: "active" }],
};

const MOCK_REPORTS = [
  {
    id: "rep-1",
    scan_run_id: "scan-102",
    format: "pdf",
    version: 1,
    sha256: "9b8f3e210a1234567890abcdef",
    status: "ready",
    created_at: NOW,
  },
];

const MOCK_AUDIT_LOGS = [
  {
    id: "log-1",
    action: "scan.completed",
    resource_type: "scan_run",
    resource_id: "scan-102",
    created_at: NOW,
  },
];

function installSuccessApiMock() {
  mockApiJson.mockImplementation(async (url: string) => {
    if (url.startsWith("/api/v1/scans?")) return MOCK_SCANS;
    if (url.startsWith("/api/v1/findings?")) return MOCK_FINDINGS;
    if (url.startsWith("/api/v1/targets?")) return MOCK_TARGETS;
    if (url.startsWith("/api/v1/projects?")) return MOCK_PROJECTS;
    if (url.startsWith("/api/v1/reports?")) return MOCK_REPORTS;
    if (url.startsWith("/api/v1/audit-logs?")) return MOCK_AUDIT_LOGS;
    if (url.includes("/status")) {
      return {
        id: "scan-live",
        state: "scanning",
        coverage_pct: null,
        risk_score: null,
        assets_discovered: 24,
        engines_completed: 6,
        engines_total: 15,
        active_engine: "http_headers",
      };
    }
    if (url.includes("/engines")) return { items: [] };
    return { items: [] };
  });
}

describe("Dashboard Overview UI", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
    mockPush.mockReset();
  });

  it("renders layout-matched loading skeletons first, then displays real telemetry and trajectory chart", async () => {
    installSuccessApiMock();
    render(<DashboardPage />);

    expect(screen.getByLabelText(/Loading workspace overview/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText(/75 \/ 100/i)).toBeTruthy();
    });

    expect(screen.getByText(/82%/i)).toBeTruthy();
    expect(screen.getByText(/Missing Strict-Transport-Security header/i)).toBeTruthy();
    expect(screen.getByText(/Storefront/i)).toBeTruthy();
    expect(screen.getByText(/9b8f3e21/i)).toBeTruthy();
  });

  it("toggles posture trajectory between chart and accessible data table", async () => {
    installSuccessApiMock();
    render(<DashboardPage />);

    const toggleBtn = await screen.findByRole("button", { name: /View data/i });
    fireEvent.click(toggleBtn);

    const table = screen.getByRole("table", { name: /Posture and coverage history/i });
    expect(within(table).getByText("79.0")).toBeTruthy();
    expect(within(table).getByText("71.0")).toBeTruthy();
  });

  it("filters priority triage queue and offers filter reset when empty", async () => {
    installSuccessApiMock();
    render(<DashboardPage />);

    await screen.findByText(/Missing Strict-Transport-Security header/i);

    fireEvent.click(screen.getByRole("tab", { name: /Confirmed/i }));
    expect(screen.getByText(/Missing Strict-Transport-Security header/i)).toBeTruthy();
    expect(screen.queryByText(/Form label contrast below 4.5:1/i)).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /Needs review/i }));
    expect(screen.getByText(/Form label contrast below 4.5:1/i)).toBeTruthy();
  });

  it("renders live active scan monitor when a scan is currently running", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/scans?")) {
        return {
          items: [
            {
              id: "scan-live",
              project_id: "proj-1",
              target_id: "tgt-1",
              mode: "public",
              state: "scanning",
              coverage_pct: null,
              risk_score: null,
              created_at: NOW,
            },
          ],
        };
      }
      if (url.includes("/status")) {
        return {
          id: "scan-live",
          state: "scanning",
          coverage_pct: null,
          risk_score: null,
          assets_discovered: 24,
          engines_completed: 6,
          engines_total: 15,
          active_engine: "http_headers",
        };
      }
      if (url.includes("/engines")) return { items: [] };
      if (url.startsWith("/api/v1/targets?")) return MOCK_TARGETS;
      return { items: [] };
    });

    render(<DashboardPage />);
    expect(await screen.findByText(/Live Scan Pipeline/i)).toBeTruthy();
    expect(await screen.findByText(/6 \/ 15 engines/i)).toBeTruthy();
    expect(screen.getByText(/HTTP Security Headers/i)).toBeTruthy();
  });

  it("surfaces recoverable error banner when all endpoints fail and retries on click", async () => {
    mockApiJson.mockRejectedValue(new Error("Gateway unreachable"));
    render(<DashboardPage />);

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(/Gateway unreachable/i)).toBeTruthy();

    installSuccessApiMock();
    fireEvent.click(within(alert).getByRole("button", { name: /Retry/i }));

    expect(await screen.findByText(/Missing Strict-Transport-Security header/i)).toBeTruthy();
  });

  it("keeps quick-audit consent unchecked by default and requires explicit authorization", async () => {
    installSuccessApiMock();
    render(<DashboardPage />);

    const checkbox = (await screen.findByRole("checkbox")) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    const urlInput = screen.getByLabelText(/Quick public audit/i);
    fireEvent.change(urlInput, { target: { value: "https://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Launch Quick Audit/i }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
