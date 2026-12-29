import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, within } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/",
}));

import LandingPage from "@/app/page";

describe("LandingPage", () => {
  beforeEach(() => {
    mockPush.mockClear();
    window.sessionStorage.clear();
    document.cookie = "wa_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("validates quick-start URLs and redirects unauthenticated users to /login with quick_url", () => {
    render(<LandingPage />);

    const input = screen.getByLabelText(/Website URL to audit/i);
    const submit = screen.getByRole("button", { name: /Start free audit/i });

    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.click(submit);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "example.com" } });
    fireEvent.click(submit);

    expect(window.sessionStorage.getItem("wa_pending_quick_url")).toBe("https://example.com");
    expect(mockPush).toHaveBeenCalledWith("/login?quick_url=https%3A%2F%2Fexample.com");
  });

  it("redirects signed-in users directly to /dashboard with quick_url", () => {
    document.cookie = "wa_csrf=test-csrf-token; path=/";
    render(<LandingPage />);

    const input = screen.getByLabelText(/Website URL to audit/i);
    fireEvent.change(input, { target: { value: "https://example.org" } });
    fireEvent.click(screen.getByRole("button", { name: /Start free audit/i }));

    expect(mockPush).toHaveBeenCalledWith("/dashboard?quick_url=https%3A%2F%2Fexample.org");
  });

  it("switches interactive hero workbench panels cleanly", () => {
    render(<LandingPage />);

    const preview = screen.getByLabelText(/Sample audit output preview/i);
    expect(within(preview).getByText(/Sample output/i)).toBeTruthy();
    expect(within(preview).getByText(/Permissive wildcard origin with credentials/i)).toBeTruthy();

    fireEvent.click(within(preview).getByRole("button", { name: /Chromium Lab Metrics/i }));
    expect(within(preview).getByText(/Chromium Lab Core Web Vitals/i)).toBeTruthy();

    fireEvent.click(within(preview).getByRole("button", { name: /axe-core & Not tested/i }));
    expect(within(preview).getByText(/Offline axe-core v4.14.1/i)).toBeTruthy();
  });

  it("switches SSRF topology stages, Bento coverage simulator, and 3D engine stack layers", () => {
    render(<LandingPage />);

    fireEvent.click(screen.getByRole("tab", { name: /Internal Network & Egress Proxy/i }));
    expect(screen.getByText(/169\.254\.169\.254 metadata endpoint/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /All 13 Public Adapters/i }));
    expect(screen.getByText(/88%/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Exploded Stack/i }));
    expect(screen.getByText(/3D ENGINE STACK · EXPLODED STACK/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Deep \(Disabled\)/i }));
    expect(screen.getAllByText(/Disabled by default/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/SCAN_DEEP_ENABLED=false/i)).toBeTruthy();
  });

  it("omits demo, pricing, and billing links from the landing page and PublicShell", () => {
    render(<LandingPage />);

    const hrefs = screen.getAllByRole("link").map((el) => el.getAttribute("href") || "");
    expect(hrefs.some((h) => h.includes("/demo") || h.includes("pricing") || h.includes("billing"))).toBe(false);
    expect(screen.queryByRole("link", { name: /live demo/i })).toBeNull();
  });
});
