import React, { useState } from "react";
import { beforeEach, describe, expect, it, jest as jestGlobals } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

declare const jest: {
  mock: (moduleName: string, factory: () => unknown) => void;
};

const mockPush = jestGlobals.fn();
const mockApiJson = jestGlobals.fn<(url: string, ...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: jestGlobals.fn() }),
}));

jest.mock("@/lib/api-client", () => ({
  apiJson: (url: string, ...args: unknown[]) => mockApiJson(url, ...args),
}));

import { CommandPalette } from "@/components/ui/command-palette";

function PaletteHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open palette
      </button>
      <CommandPalette open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

describe("CommandPalette", () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockApiJson.mockReset();
    mockApiJson.mockResolvedValue({
      items: [
        {
          id: "f_1",
          rule_id: "SEC-HDR-001",
          title: "Missing Content-Security-Policy",
          severity: "high",
          affected_asset: "https://example.com",
        },
      ],
    });
  });

  it("traps focus inside the dialog and restores focus on Escape", async () => {
    render(<PaletteHarness />);
    const trigger = screen.getByRole("button", { name: "Open palette" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const closeBtn = screen.getByRole("button", { name: "Close command palette" });
    closeBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("navigates listbox options with ArrowDown and ArrowUp and tracks aria-activedescendant", async () => {
    render(<CommandPalette open onClose={jestGlobals.fn()} />);
    const input = await screen.findByRole("combobox");
    const firstActive = input.getAttribute("aria-activedescendant");
    expect(firstActive).toBeTruthy();

    fireEvent.keyDown(input, { key: "ArrowDown" });
    const secondActive = input.getAttribute("aria-activedescendant");
    expect(secondActive).toBeTruthy();
    expect(secondActive).not.toBe(firstActive);

    const activeEl = document.getElementById(secondActive as string);
    expect(activeEl?.getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.getAttribute("aria-activedescendant")).toBe(firstActive);
  });

  it("routes pasted URLs to Scan Setup instead of silently posting quick-start", async () => {
    const onClose = jestGlobals.fn();
    render(<CommandPalette open onClose={onClose} />);
    const input = await screen.findByRole("combobox");

    fireEvent.change(input, { target: { value: "https://example.com" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        "/dashboard/scan-setup?quick_url=https%3A%2F%2Fexample.com"
      );
    });
    expect(onClose).toHaveBeenCalled();

    const quickStartCalls = mockApiJson.mock.calls.filter(
      (call) => typeof call[0] === "string" && call[0].includes("quick-start")
    );
    expect(quickStartCalls).toHaveLength(0);
  });

  it("surfaces a visible status notice when findings loading fails", async () => {
    mockApiJson.mockRejectedValueOnce(new Error("Gateway unavailable"));
    render(<CommandPalette open onClose={jestGlobals.fn()} />);

    const notice = await screen.findByRole("status");
    expect(notice.textContent).toContain("Gateway unavailable");
  });
});
