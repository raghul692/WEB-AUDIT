import React from "react";
import { beforeAll, beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();
const mockReplace = jestGlobals.fn();
const mockApiRequest = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<Response>>();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/dashboard/scan-setup",
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock("@/lib/api-client", () => ({
  apiRequest: (url: string, ...args: unknown[]) => mockApiRequest(url, ...args),
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import { AppShell } from "@/components/app-shell";
import ScanSetupPage from "@/app/(dashboard)/dashboard/scan-setup/page";
import DeveloperApiKeysPage from "@/app/(dashboard)/dashboard/developer/page";
import DashboardTeamPage from "@/app/(dashboard)/dashboard/team/page";
import DashboardSettingsPage from "@/app/(dashboard)/dashboard/settings/page";

const ME_PAYLOAD = {
  id: "u-1",
  email: "auditor@example.com",
  display_name: "Lead Auditor",
  role: "owner",
  is_platform_admin: false,
  scan_deep_enabled: false,
  workspace_id: "ws-1",
  workspace_name: "Primary Workspace",
  workspace_slug: "primary-workspace",
  workspace_data_region: "ap-south-1",
  workspace_require_mfa: false,
  workspace_enforce_sso: false,
  email_verified: true,
  mfa_enabled: false,
  preferences: {
    timezone: "Asia/Kolkata",
    landing_route: "/dashboard",
  },
};

describe("AuthUserContext deduplication inside AppShell", () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = jestGlobals.fn();
  });

  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockApiRequest.mockReset();
    mockApiJson.mockReset();

    mockApiRequest.mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/auth/me")) {
        return {
          ok: true,
          status: 200,
          json: async () => ME_PAYLOAD,
        } as unknown as Response;
      }
      if (url.includes("/api/v1/workspaces")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [{ id: "ws-1", name: "Primary Workspace", slug: "primary-workspace" }],
          }),
        } as unknown as Response;
      }
      return { ok: true, status: 200, json: async () => ({ items: [] }) } as unknown as Response;
    });

    mockApiJson.mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/auth/me")) {
        return ME_PAYLOAD;
      }
      if (url.includes("/api/v1/targets")) {
        return { items: [] };
      }
      if (url.includes("/api-keys")) {
        return { items: [] };
      }
      if (url.includes("/webhooks")) {
        return { items: [] };
      }
      if (url.includes("/members")) {
        return { items: [{ id: "m-1", user_id: "u-1", email: "auditor@example.com", role: "owner", invitation_state: "active" }] };
      }
      if (url.includes("/audit-logs")) {
        return { items: [] };
      }
      return {};
    });
  });

  it("fetches /api/v1/auth/me once on AppShell mount across subroute page switches", async () => {
    const { rerender } = render(
      <AppShell>
        <ScanSetupPage />
      </AppShell>
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText("example.com")).toBeTruthy();
    });

    rerender(
      <AppShell>
        <DeveloperApiKeysPage />
      </AppShell>
    );
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Developer & API keys/i })).toBeTruthy();
    });

    rerender(
      <AppShell>
        <DashboardTeamPage />
      </AppShell>
    );
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Team & RBAC Access/i })).toBeTruthy();
    });

    rerender(
      <AppShell>
        <DashboardSettingsPage />
      </AppShell>
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/Display name/i)).toBeTruthy();
    });

    const authMeRequestCalls = mockApiRequest.mock.calls.filter(
      (call) => typeof call[0] === "string" && call[0].includes("/api/v1/auth/me")
    );
    const authMeJsonCalls = mockApiJson.mock.calls.filter(
      (call) => typeof call[0] === "string" && call[0].includes("/api/v1/auth/me")
    );

    expect(authMeRequestCalls).toHaveLength(1);
    expect(authMeJsonCalls).toHaveLength(0);
  });
});
