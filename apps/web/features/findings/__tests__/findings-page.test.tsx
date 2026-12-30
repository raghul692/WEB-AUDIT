import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: jestGlobals.fn(), replace: jestGlobals.fn() }),
  usePathname: () => "/dashboard/findings",
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import DashboardFindingsPage from "@/app/(dashboard)/dashboard/findings/page";

const FINDINGS_RES = {
  items: [
    {
      id: "f-1",
      scan_id: "scan-11112222",
      rule_id: "TLS-001",
      title: "Weak TLS 1.0 Cipher Accepted",
      severity: "critical",
      verification: "confirmed",
      confidence: "high",
      status: "open",
      affected_asset: "https://shop.example.com",
      engine: "tls_ssl",
      category: "TLS",
      evidence_json: { cipher: "TLS_RSA_WITH_3DES_EDE_CBC_SHA" },
      remediation_summary: "Disable TLS 1.0 and 1.1 on edge load balancer.",
    },
    {
      id: "f-2",
      scan_id: "scan-11112222",
      rule_id: "HDR-004",
      title: "Missing Content-Security-Policy",
      severity: "high",
      verification: "likely",
      confidence: "medium",
      status: "triaged",
      affected_asset: "https://shop.example.com/checkout",
      engine: "headers",
      category: "Headers",
      evidence_json: { missing: "content-security-policy" },
      remediation_summary: "Emit strict nonce-based CSP header.",
    },
    {
      id: "f-3",
      scan_id: "scan-11112222",
      rule_id: "INFO-009",
      title: "Server Banner Exposed",
      severity: "low",
      verification: "not_tested",
      confidence: "low",
      status: "accepted_risk",
      affected_asset: "https://shop.example.com/robots.txt",
      engine: "headers",
      category: "Headers",
      evidence_json: { server: "nginx" },
    },
  ],
};

describe("Findings workspace redesign", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
  });

  it("renders DirectorySkeleton while loading, then displays live MetricStrip, distribution bar, and Refresh control", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/findings")) return FINDINGS_RES;
      return { items: [] };
    });

    render(<DashboardFindingsPage />);
    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Weak TLS 1.0 Cipher Accepted")).toBeTruthy();
    });

    expect(screen.getByLabelText(/Findings posture metrics/i)).toBeTruthy();
    expect(screen.getByLabelText(/Severity and verification breakdown/i)).toBeTruthy();

    const refreshBtn = screen.getByRole("button", { name: /Refresh/i });
    expect(refreshBtn).toBeTruthy();

    fireEvent.click(refreshBtn);
    await waitFor(() => {
      expect(mockApiJson).toHaveBeenCalledTimes(2);
    });
  });

  it("shows error banner on failure and retries cleanly", async () => {
    mockApiJson.mockRejectedValueOnce(new Error("Findings API offline"));
    render(<DashboardFindingsPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Findings API offline/i);

    mockApiJson.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/findings")) return FINDINGS_RES;
      return { items: [] };
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(await screen.findByText("Weak TLS 1.0 Cipher Accepted")).toBeTruthy();
  });
});
