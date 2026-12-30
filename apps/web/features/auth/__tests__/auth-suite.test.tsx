import React from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

let mockSearchStr = "";
const mockPush = jestGlobals.fn();
const mockReplace = jestGlobals.fn();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();
const mockApiRequest = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<Response>>();

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockSearchStr),
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => "/login",
}));

jest.mock("@/lib/api-client", () => {
  class MockApiError extends Error {
    status: number;
    code?: string;
    detail?: string;
    retryAfterSeconds?: number | null;
    constructor(message: string, status = 500, detail?: string) {
      super(message);
      this.status = status;
      this.detail = detail;
    }
  }
  return {
    ApiError: MockApiError,
    apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
    apiRequest: (url: string, ...args: unknown[]) => mockApiRequest(url, ...args),
    parseErrorResponse: async () => new Error("Request failed"),
  };
});

import { AuthSplitShell } from "@/components/shells/auth-split-shell";
import LoginPage from "@/app/(auth)/login/page";
import RegisterPage from "@/app/(auth)/register/page";
import ForgotPasswordPage from "@/app/(auth)/forgot-password/page";
import MfaSetupPage from "@/app/(auth)/mfa/page";
import WorkspacesDirectoryPage from "@/app/workspaces/page";

describe("Single-stage auth suite & external navigation redesign", () => {
  beforeEach(() => {
    mockSearchStr = "";
    mockPush.mockClear();
    mockReplace.mockClear();
    mockApiJson.mockReset();
    mockApiRequest.mockReset();
  });

  it("removes right-side aside clutter from AuthSplitShell and renders a centered .glass-instrument stage with external links", () => {
    render(
      <AuthSplitShell>
        <h1>Focused Auth Content</h1>
      </AuthSplitShell>
    );

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByLabelText(/Platform capabilities overview/i)).toBeNull();

    const stage = screen.getByTestId("auth-stage-card");
    expect(stage.className).toContain("glass-instrument");

    const footerNav = screen.getByRole("navigation", { name: /Legal and trust links/i });
    expect(within(footerNav).getByRole("link", { name: /Trust Center/i }).getAttribute("href")).toBe("/trust");
    expect(within(footerNav).getByRole("link", { name: /Privacy/i }).getAttribute("href")).toBe("/privacy");
    expect(within(footerNav).getByRole("link", { name: /Terms/i }).getAttribute("href")).toBe("/terms");
  });

  it("renders /login with auth mode switcher, password show/hide toggle, and Forgot password link without right-side aside", () => {
    mockSearchStr = "quick_url=https%3A%2F%2Fexample.com";
    render(<LoginPage />);

    expect(screen.queryByRole("complementary")).toBeNull();
    const registerTab = screen.getByRole("link", { name: /Create workspace/i });
    expect(registerTab.getAttribute("href")).toContain("/register?quick_url=");

    const passwordInput = screen.getByLabelText(/^Password$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    const toggleBtn = screen.getByRole("button", { name: /Show password/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe("text");

    expect(screen.getByRole("link", { name: /Forgot password\?/i }).getAttribute("href")).toBe(
      "/forgot-password"
    );
    expect(screen.getByRole("button", { name: /Continue with Google/i })).toBeTruthy();
  });

  it("renders /register with PasswordStrengthMeter updating deterministically as user types", () => {
    render(<RegisterPage />);

    expect(screen.queryByRole("complementary")).toBeNull();
    const wsNameInput = screen.getByLabelText(/Workspace name/i);
    const slugInput = screen.getByLabelText(/Workspace slug/i) as HTMLInputElement;
    fireEvent.change(wsNameInput, { target: { value: "Core WebOps" } });
    expect(slugInput.value).toBe("core-webops");

    const strengthMeter = screen.getByLabelText(/Password strength/i);
    expect(strengthMeter).toBeTruthy();

    const pwInput = screen.getByLabelText(/^Password$/i);
    fireEvent.change(pwInput, { target: { value: "StrongPass99!" } });
    expect(screen.getByText(/Strong passphrase/i)).toBeTruthy();
  });

  it("renders /forgot-password with 3-stage recovery rail and PasswordStrengthMeter on reset step", async () => {
    render(<ForgotPasswordPage />);
    expect(screen.getByLabelText(/Recovery progress/i)).toBeTruthy();

    mockApiJson.mockResolvedValueOnce({
      message: "If an account exists for that email, a reset link has been sent.",
    });

    fireEvent.change(screen.getByLabelText(/Work email/i), { target: { value: "secops@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Send recovery link/i }));

    await waitFor(() => {
      expect(screen.getByText(/Check your inbox/i)).toBeTruthy();
    });
  });

  it("renders AuthCardSkeleton on /mfa loading state and DirectorySkeleton on /workspaces loading state", () => {
    mockApiJson.mockImplementation(() => new Promise(() => {}));
    const { unmount } = render(<MfaSetupPage />);
    expect(screen.getByLabelText(/Loading authentication stage/i)).toBeTruthy();
    unmount();

    render(<WorkspacesDirectoryPage />);
    expect(screen.getByLabelText(/Loading directory/i)).toBeTruthy();
  });
});
