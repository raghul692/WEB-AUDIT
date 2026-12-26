import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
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
  usePathname: () => "/dashboard",
}));

jest.mock("@/lib/api-client", () => ({
  apiRequest: (url: string, ...args: unknown[]) => mockApiRequest(url, ...args),
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import { PublicShell } from "@/components/shells/public-shell";
import { AppShell } from "@/components/app-shell";
import { CommandPalette } from "@/components/ui/command-palette";
import robots from "@/app/robots";

describe("Free platform navigation integrity", () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockApiRequest.mockReset();
    mockApiJson.mockReset();
    mockApiJson.mockResolvedValue({ items: [] });
    mockApiRequest.mockImplementation(async (url: string) => {
      if (url.includes("/api/v1/auth/me")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "u-1",
            email: "auditor@example.com",
            role: "owner",
            workspace_id: "ws-1",
            workspace_name: "Primary Workspace",
            workspace_slug: "primary-workspace",
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [{ id: "ws-1", name: "Primary Workspace", slug: "primary-workspace" }] }),
      } as unknown as Response;
    });
  });

  it("omits pricing and billing links from PublicShell header and footer", () => {
    render(
      <PublicShell>
        <div>Body</div>
      </PublicShell>
    );
    const links = screen.getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href") || "");
    expect(hrefs.some((h) => h.includes("/pricing") || h.includes("billing"))).toBe(false);
    expect(screen.queryByRole("link", { name: /pricing/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /billing/i })).toBeNull();
  });

  it("omits billing navigation from AppShell sidebar", async () => {
    render(
      <AppShell>
        <div>Dashboard Content</div>
      </AppShell>
    );
    await waitFor(() => {
      expect(screen.getByText("Dashboard Content")).toBeTruthy();
    });
    const links = screen.getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href") || "");
    expect(hrefs.some((h) => h.includes("billing") || h.includes("pricing"))).toBe(false);
    expect(screen.queryByRole("link", { name: /billing/i })).toBeNull();
  });

  it("omits billing items from CommandPalette quick navigation", async () => {
    render(<CommandPalette open onClose={jestGlobals.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole("combobox")).toBeTruthy();
    });
    expect(screen.queryByText(/billing/i)).toBeNull();
    expect(screen.queryByText(/pricing/i)).toBeNull();
  });

  it("excludes /pricing from robots.txt allow list", () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const allowed = rules.flatMap((r) => (Array.isArray(r.allow) ? r.allow : r.allow ? [r.allow] : []));
    expect(allowed).not.toContain("/pricing");
  });
});
