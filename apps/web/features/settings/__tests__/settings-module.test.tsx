import React from "react";
import { beforeAll, beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockApiJson = jestGlobals.fn<(url: string, init?: RequestInit) => Promise<unknown>>();

jest.mock("@/lib/api-client", () => {
  class MockApiError extends Error {
    status: number;
    code: string;
    detail: string;
    retryAfterSeconds: number | null;
    constructor(
      status: number,
      code: string,
      detail: string,
      retryAfterSeconds: number | null = null
    ) {
      super(detail);
      this.status = status;
      this.code = code;
      this.detail = detail;
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
  return {
    ApiError: MockApiError,
    apiJson: (url: string, init?: RequestInit) => mockApiJson(url, init),
  };
});

import DashboardSettingsPage from "@/app/(dashboard)/dashboard/settings/page";
import { APPEARANCE_STORAGE_KEY } from "@/features/settings/appearance-engine";

function buildDefaultMeResponse(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-1",
    email: "architect@audit.local",
    display_name: "Raghul Principal",
    role: "owner",
    workspace_id: "ws-1",
    workspace_name: "Acme Security",
    workspace_slug: "acme-sec",
    workspace_data_region: "ap-south-1",
    workspace_require_mfa: true,
    workspace_enforce_sso: false,
    email_verified: true,
    mfa_enabled: true,
    preferences: {
      timezone: "Asia/Kolkata",
      landing_route: "/dashboard",
      critical_alerts: true,
      scan_digest: true,
    },
    ...overrides,
  };
}

function setupDefaultApiMock(options?: {
  failSessionRevoke?: boolean;
  failNotificationPatch?: boolean;
}) {
  mockApiJson.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = (init?.method || "GET").toUpperCase();

    if (url === "/api/v1/auth/me") {
      return buildDefaultMeResponse();
    }
    if (url === "/api/v1/auth/sessions" && method === "GET") {
      return [
        {
          id: "sess-current",
          device_label: "Workstation Chrome",
          browser: "Chrome 131",
          os: "Windows 11",
          ip_address: "203.0.113.10",
          location: "Bengaluru, IN",
          last_active_at: "2026-12-30T14:00:00Z",
          created_at: "2026-12-29T10:00:00Z",
          is_current: true,
        },
        {
          id: "sess-mobile",
          device_label: "iPhone Safari",
          browser: "Safari Mobile",
          os: "iOS 19",
          ip_address: "198.51.100.42",
          location: "Chennai, IN",
          last_active_at: "2026-12-30T12:00:00Z",
          created_at: "2026-12-28T09:00:00Z",
          is_current: false,
        },
      ];
    }
    if (url.startsWith("/api/v1/auth/sessions/") && method === "DELETE") {
      if (options?.failSessionRevoke) {
        throw new Error("Session revocation failed upstream");
      }
      return { revoked: true };
    }
    if (url.includes("/api-keys")) {
      return [
        {
          id: "key-1",
          name: "CI Gate Runner",
          key_prefix: "wa_live_98ab",
          scopes: ["read", "scan"],
          last_used_at: null,
          expires_at: "2027-03-30T00:00:00Z",
          created_at: "2026-12-01T00:00:00Z",
        },
      ];
    }
    if (url === "/api/v1/webhooks") {
      return [
        {
          id: "wh-1",
          name: "PagerDuty Security Hook",
          url: "https://hooks.example.com/pd",
          is_active: true,
          event_types: ["scan.completed"],
        },
      ];
    }
    if (url.startsWith("/api/v1/audit-logs")) {
      return [
        {
          id: "log-1",
          action: "auth.mfa_verified",
          resource_type: "user_session",
          actor_email: "architect@audit.local",
          ip_address: "203.0.113.10",
          created_at: "2026-12-30T14:05:00Z",
        },
      ];
    }
    if (url === "/api/v1/auth/me/preferences" && method === "PATCH") {
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      if (options?.failNotificationPatch && parsedBody.notifications) {
        throw new Error("Notification service unavailable");
      }
      return buildDefaultMeResponse();
    }
    return {};
  });
}

describe("Enterprise Settings Module (Phases 4–5)", () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = jestGlobals.fn();
  });

  beforeEach(() => {
    mockApiJson.mockReset();
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-contrast");
    document.documentElement.removeAttribute("data-reduced-motion");
    document.documentElement.className = "dark";
    setupDefaultApiMock();
  });

  it("detects dirty state, surfaces Zod validation errors, and guards tab switching", async () => {
    render(<DashboardSettingsPage />);

    const nameInput = await screen.findByLabelText(/Display name/i);
    fireEvent.change(nameInput, { target: { value: "A" } });

    expect(await screen.findByText(/You have unsaved changes/i)).toBeTruthy();

    const saveBtn = screen.getByRole("button", { name: /Save changes/i });
    fireEvent.click(saveBtn);

    expect(await screen.findByText(/Display name must be at least 2 characters/i)).toBeTruthy();
    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);

    // Attempt switching to Notifications tab while dirty -> opens unsaved-changes guard
    fireEvent.click(screen.getByRole("tab", { name: /Notifications/i }));
    expect(await screen.findByText(/Unsaved changes in current section/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Discard & switch/i }));
    expect(await screen.findByText(/Notification Delivery Matrix/i)).toBeTruthy();
  });

  it("supports vertical keyboard navigation across sidebar tabs and Cmd/Ctrl+K quick search", async () => {
    render(<DashboardSettingsPage />);
    await screen.findByLabelText(/Display name/i);

    const accountTab = screen.getByRole("tab", { name: /Account & Profile/i });
    accountTab.focus();
    fireEvent.keyDown(accountTab, { key: "ArrowDown" });

    const appearanceTab = screen.getByRole("tab", { name: /Appearance & A11y/i });
    expect(appearanceTab.getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(appearanceTab, { key: "End" });
    const privacyTab = screen.getByRole("tab", { name: /Privacy, Data & Audit/i });
    expect(privacyTab.getAttribute("aria-selected")).toBe("true");

    // Quick Search Settings Cmd+K jump
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const searchInput = screen.getByLabelText(/Quick Search Settings/i);
    expect(document.activeElement).toBe(searchInput);

    fireEvent.change(searchInput, { target: { value: "ai model" } });
    const match = await screen.findByRole("option", { name: /AI Advisory Configuration/i });
    fireEvent.mouseDown(match);

    expect(await screen.findByText(/AI Advisory & Model Defaults/i)).toBeTruthy();
  });

  it("applies theme, high-contrast, and reduced-motion attributes to documentElement immediately", async () => {
    render(<DashboardSettingsPage />);
    await screen.findByLabelText(/Display name/i);

    fireEvent.click(screen.getByRole("tab", { name: /Appearance & A11y/i }));

    const lightRadio = await screen.findByRole("radio", { name: /Daylight Stone/i });
    fireEvent.click(lightRadio);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.classList.contains("light")).toBe(true);

    const highContrastSwitch = screen.getByRole("switch", { name: /High-contrast mode/i });
    fireEvent.click(highContrastSwitch);
    expect(highContrastSwitch.getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.dataset.contrast).toBe("high");

    const reducedMotionSwitch = screen.getByRole("switch", { name: /Reduced motion/i });
    fireEvent.click(reducedMotionSwitch);
    expect(reducedMotionSwitch.getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.dataset.reducedMotion).toBe("true");
    expect(document.documentElement.classList.contains("reduce-motion")).toBe(true);

    await waitFor(() => {
      expect(screen.getByText(/Appearance & accessibility preferences applied/i)).toBeTruthy();
    });

    const stored = JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) || "{}");
    expect(stored.theme).toBe("light");
    expect(stored.highContrast).toBe(true);
    expect(stored.reducedMotion).toBe(true);
  });

  it("rolls back optimistic session revocation and notification toggle on API failure", async () => {
    setupDefaultApiMock({ failSessionRevoke: true, failNotificationPatch: true });
    render(<DashboardSettingsPage />);

    // Session revocation rollback
    expect(await screen.findByText("iPhone Safari")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Revoke$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Session revocation failed upstream/i)).toBeTruthy();
    });
    expect(screen.getByText("iPhone Safari")).toBeTruthy();

    // Notification matrix rollback
    fireEvent.click(screen.getByRole("tab", { name: /Notifications/i }));
    const emailSwitch = await screen.findByRole("switch", { name: /Security Alerts via Email/i });
    expect(emailSwitch.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(emailSwitch);
    await waitFor(() => {
      expect(screen.getByText(/Notification service unavailable/i)).toBeTruthy();
    });
    expect(emailSwitch.getAttribute("aria-checked")).toBe("true");
  });

  it("enforces typed confirmation text and MFA step-up before unlocking Danger Zone delete button", async () => {
    render(<DashboardSettingsPage />);
    await screen.findByLabelText(/Display name/i);

    fireEvent.click(screen.getByRole("button", { name: /Delete account/i }));

    const dialog = await screen.findByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /Permanently Delete/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const textInput = within(dialog).getByLabelText(/Type "DELETE MY ACCOUNT" to confirm/i);
    fireEvent.change(textInput, { target: { value: "DELETE MY ACCOUNT" } });
    // Still disabled because mfaEnabled=true requires 6-digit MFA code
    expect(confirmBtn.disabled).toBe(true);

    const mfaInput = within(dialog).getByLabelText(/Authenticator MFA code/i);
    fireEvent.change(mfaInput, { target: { value: "654321" } });
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("filters audit logs and clears local draft cache in Privacy tab", async () => {
    window.localStorage.setItem("wa_draft_scan_setup", "cached-payload");
    render(<DashboardSettingsPage />);
    await screen.findByLabelText(/Display name/i);

    fireEvent.click(screen.getByRole("tab", { name: /Privacy, Data & Audit/i }));
    expect(await screen.findByText("auth.mfa_verified")).toBeTruthy();

    const filterInput = screen.getByLabelText(/Filter recent audit activity/i);
    fireEvent.change(filterInput, { target: { value: "nonexistent-action" } });
    expect(screen.getByText(/No matching audit log events recorded/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Clear local cache/i }));
    expect(window.localStorage.getItem("wa_draft_scan_setup")).toBeNull();
  });
});
