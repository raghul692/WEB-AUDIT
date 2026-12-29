import React from "react";
import { describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { render, screen } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/trust",
}));

import TrustCenterPage from "@/app/(public)/trust/page";
import SecurityArchitecturePage from "@/app/(public)/trust/security/page";
import TermsPage from "@/app/(public)/terms/page";
import PrivacyPage from "@/app/(public)/privacy/page";

describe("Footer-linked public pages", () => {
  it("renders Trust Center with verified sandbox & SSRF controls", () => {
    render(<TrustCenterPage />);
    expect(screen.getByRole("heading", { level: 1, name: /Security, privacy, and honest scope boundaries/i })).toBeTruthy();
    expect(screen.getAllByText(/Read-only worker-public/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/FORCE ROW LEVEL SECURITY/i).length).toBeGreaterThan(0);
  });

  it("renders Security Architecture with defense layers and container topology", () => {
    render(<SecurityArchitecturePage />);
    expect(screen.getByRole("heading", { level: 1, name: /Tenant isolation, secretless workers/i })).toBeTruthy();
    expect(screen.getByText(/Architectural Defense Matrix/i)).toBeTruthy();
    expect(screen.getByText(/Container Topology & Data Custody/i)).toBeTruthy();
  });

  it("renders Terms of Service with responsible-use sections", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1, name: /Terms of Service/i })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /Authorized Testing & Domain Proof/i })).toBeTruthy();
  });

  it("renders Privacy Policy & DPA with pre-persistence redaction and AI flag truth", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1, name: /Pre-persistence redaction/i })).toBeTruthy();
    expect(screen.getByText(/AI_ENABLED=false/i)).toBeTruthy();
  });
});
