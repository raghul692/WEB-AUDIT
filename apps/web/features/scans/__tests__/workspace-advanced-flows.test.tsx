import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();
const mockReplace = jestGlobals.fn();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();
const mockApiRequest = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<Response>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/dashboard/webhooks",
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
  apiRequest: (url: string, ...args: unknown[]) => mockApiRequest(url, ...args),
}));

import { AppShell } from "@/components/app-shell";
import EvidenceVaultPage from "@/app/(dashboard)/dashboard/evidence/page";
import RestApiPlaygroundPage from "@/app/(dashboard)/dashboard/api-playground/page";
import RecurringSchedulesPage from "@/app/(dashboard)/dashboard/schedules/page";
import CiCdReleaseGatesPage from "@/app/(dashboard)/dashboard/ci-gates/page";

describe("Sidebar & Advanced End-to-End Flows", () => {
  beforeEach(() => {
    mockApiJson.mockReset();
    mockApiRequest.mockReset();
    mockPush.mockReset();
    mockReplace.mockReset();
  });

  it("renders AppShell sidebar with custom dark scroll container and gates Workers by platform admin", async () => {
    mockApiRequest.mockImplementation(async (url: string) => {
      if (url.includes("/auth/me")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "u-1",
            email: "ops@audit.local",
            role: "owner",
            is_platform_admin: true,
            workspace_id: "ws-1",
            workspace_name: "raghul",
            workspace_slug: "raghul",
          }),
        } as unknown as Response;
      }
      if (url.includes("/workspaces")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ items: [{ id: "ws-1", name: "raghul", slug: "raghul" }] }),
        } as unknown as Response;
      }
      return { ok: true, status: 200, json: async () => ({ status: "ok" }) } as unknown as Response;
    });

    const { container } = render(
      <AppShell>
        <div>Body content</div>
      </AppShell>
    );

    await waitFor(() => {
      expect(screen.getByText("ops@audit.local")).toBeTruthy();
    });

    expect(container.querySelector(".sidebar-scroll")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Advanced/i }));
    expect(screen.getByRole("link", { name: "Workers" })).toBeTruthy();
  });

  it("loads real Evidence Vault artifacts from /api/v1/evidence and links to access audit log", async () => {
    mockApiJson.mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/evidence/art-1/content")) {
        return { header: "Strict-Transport-Security: max-age=31536000" };
      }
      if (url.includes("/api/v1/evidence")) {
        return {
          items: [
            {
              id: "art-1",
              scan_run_id: "scan-11112222",
              occurrence_id: "occ-1",
              content_type: "application/json",
              sanitized: true,
              redaction_state: "redacted",
              size_bytes: 512,
              sha256: "abcdef1234567890abcdef1234567890",
              created_at: "2026-12-30T10:00:00.000Z",
            },
          ],
        };
      }
      return { items: [] };
    });

    render(<EvidenceVaultPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/abcdef123456/i).length).toBeGreaterThan(0);
    });

    expect(screen.getByRole("link", { name: /Access audit log/i })).toBeTruthy();
  });

  it("supports POST evaluation and dynamic origin snippets in API Playground", async () => {
    mockApiRequest.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      text: async () => JSON.stringify({ decision: "pass", reasons: [] }),
    } as unknown as Response);

    render(<RestApiPlaygroundPage />);

    fireEvent.click(screen.getByRole("button", { name: /Evaluate CI Gate/i }));
    expect(screen.getByLabelText(/Request JSON body/i)).toBeTruthy();
    expect(screen.queryByText(/api\.website-audit\.dev/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Send request/i }));
    await waitFor(() => {
      expect(screen.getByText(/200 OK/i)).toBeTruthy();
    });
  });

  it("creates a recurring schedule with cron preset chip", async () => {
    mockApiJson.mockImplementation(async (url: string, init?: unknown) => {
      const req = init as { method?: string } | undefined;
      if (url === "/api/v1/schedules" && req?.method === "POST") {
        return { id: "sch-new", next_run_at: "2026-12-31T03:00:00.000Z", enabled: true };
      }
      if (url.includes("/api/v1/schedules")) {
        return [
          {
            id: "sch-1",
            target_id: "t-1",
            name: "Nightly Production",
            cron_expression: "0 3 * * *",
            timezone: "UTC",
            mode: "public",
            profile_name: "public-standard",
            enabled: true,
            next_run_at: "2026-12-31T03:00:00.000Z",
          },
        ];
      }
      if (url.includes("/api/v1/targets")) {
        return { items: [{ id: "t-1", domain: "shop.example.com", url: "https://shop.example.com", verified: true }] };
      }
      return [];
    });

    render(<RecurringSchedulesPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/Nightly Production/i).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /New schedule/i }));
    fireEvent.click(screen.getByRole("button", { name: /Every 6h/i }));
    const cronInput = screen.getByLabelText(/Cron expression/i) as HTMLInputElement;
    expect(cronInput.value).toBe("0 */6 * * *");
  });

  it("auto-evaluates selected scan immediately after creating a new CI/CD Gate policy", async () => {
    mockApiJson.mockImplementation(async (url: string, init?: unknown) => {
      const req = init as { method?: string } | undefined;
      if (url === "/api/v1/ci-gates" && req?.method === "POST") {
        return {
          id: "pol-new",
          name: "Strict Gate",
          project_id: null,
          max_critical: 0,
          max_high: 2,
          min_coverage_pct: 80,
          block_on_incomplete: true,
        };
      }
      if (url === "/api/v1/ci-gates/evaluate") {
        return {
          decision: "pass",
          reasons: [],
          critical_count: 0,
          high_count: 0,
          coverage_pct: 92,
          scan_state: "completed",
        };
      }
      if (url.includes("/api/v1/scans")) {
        return {
          items: [{ id: "scan-12345678", state: "completed", coverage_pct: 92, risk_score: 88 }],
        };
      }
      return [];
    });

    render(<CiCdReleaseGatesPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Create policy/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Create policy/i }));

    await waitFor(() => {
      expect(mockApiJson).toHaveBeenCalledWith(
        "/api/v1/ci-gates/evaluate",
        expect.objectContaining({ method: "POST" })
      );
    });
  });
});
