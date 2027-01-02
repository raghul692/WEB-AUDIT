import React, { useState } from "react";
import { describe, it, expect } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShieldAlert } from "lucide-react";
import { SeverityBadge } from "@/components/severity-badge";
import { VerificationBadge } from "@/components/verification-badge";
import { WorkflowBadge } from "@/components/workflow-badge";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBoundaryPanel } from "@/components/ui/error-boundary-panel";
import { ScoreGauge } from "@/components/ui/score-gauge";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { Button } from "@/components/ui/button";

function ModalHarness({
  disableEscape = false,
  disableBackdropClose = false,
}: {
  disableEscape?: boolean;
  disableBackdropClose?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open modal
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Secret Modal"
        description="Confirm this action carefully."
        disableEscape={disableEscape}
        disableBackdropClose={disableBackdropClose}
      >
        <input aria-label="First field" />
        <button type="button" onClick={() => setOpen(false)}>
          Done
        </button>
      </Modal>
    </div>
  );
}

function DrawerHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open drawer
      </button>
      <SlideOverDrawer open={open} onClose={() => setOpen(false)} title="Evidence Drawer">
        <button type="button" onClick={() => setOpen(false)}>
          Inspect payload
        </button>
      </SlideOverDrawer>
    </div>
  );
}

describe("Warm Graphite Primitives", () => {
  it("renders severity, workflow, and confidence badges with semantic labels", () => {
    render(
      <div>
        <SeverityBadge severity="critical" />
        <SeverityBadge severity="high" />
        <SeverityBadge severity="medium" />
        <WorkflowBadge status="resolved" />
        <ConfidenceBadge confidence="high" />
      </div>
    );
    expect(screen.getByText("Critical")).toBeTruthy();
    expect(screen.getByText("High")).toBeTruthy();
    expect(screen.getByText("Medium")).toBeTruthy();
    expect(screen.getByText("Resolved")).toBeTruthy();
    expect(screen.getByText("High Confidence")).toBeTruthy();
  });

  it("preserves verification badge honesty semantics", () => {
    render(
      <div>
        <VerificationBadge verification="confirmed" />
        <VerificationBadge verification="likely" />
        <VerificationBadge verification="potential" />
        <VerificationBadge verification="not_reproducible" />
        <VerificationBadge verification="not_tested" />
      </div>
    );
    expect(screen.getByText("Confirmed").className).toContain("text-status-verified-fg");
    expect(screen.getByText("Likely").className).toContain("text-status-low-fg");
    expect(screen.getByText("Potential").className).toContain("text-status-medium-fg");
    const notReproClass = screen.getByText("Not reproducible").className;
    expect(notReproClass).toContain("text-status-untested-fg");
    expect(notReproClass).not.toContain("verified");
    const notTestedClass = screen.getByText("Not tested").className;
    expect(notTestedClass).not.toContain("verified");
  });

  it("renders ScoreGauge as Security Posture Index and N/A when null", () => {
    const { rerender } = render(<ScoreGauge score={null} />);
    expect(screen.getByText("Security Posture Index")).toBeTruthy();
    expect(screen.getByText("0–100 · higher is healthier")).toBeTruthy();
    expect(screen.getByText("N/A")).toBeTruthy();

    rerender(<ScoreGauge score={88} formulaVersion="v2.1" />);
    expect(screen.getByText("88")).toBeTruthy();
    expect(screen.getByText("v2.1")).toBeTruthy();
    expect(screen.getByText(/Healthy\./)).toBeTruthy();
  });

  it("wires Input label, hint, and error via aria-describedby", () => {
    const { rerender } = render(<Input label="Target URL" hint="Include https://" />);
    const input = screen.getByLabelText("Target URL");
    const hintId = input.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId as string)?.textContent).toBe("Include https://");

    rerender(<Input label="Target URL" error="Invalid URL" />);
    const errored = screen.getByLabelText("Target URL");
    const errorId = errored.getAttribute("aria-describedby");
    expect(errorId).toBeTruthy();
    expect(errored.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(errorId as string)?.textContent).toBe("Invalid URL");
  });

  it("enforces Modal aria-labelledby, disableEscape, disableBackdropClose, Tab trap, and focus restore", () => {
    render(<ModalHarness disableEscape disableBackdropClose />);
    const trigger = screen.getByRole("button", { name: "Open modal" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();

    const backdrop = dialog.querySelector('[aria-hidden="true"]') as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeTruthy();

    const doneBtn = screen.getByRole("button", { name: "Done" });
    doneBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.click(doneBtn);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("enforces SlideOverDrawer Tab focus trap and focus restore on Escape", () => {
    render(<DrawerHarness />);
    const trigger = screen.getByRole("button", { name: "Open drawer" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);

    const inspectBtn = screen.getByRole("button", { name: "Inspect payload" });
    inspectBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("renders Button inline spinner with aria-busy when loading and supports success variant", () => {
    const { container } = render(
      <div>
        <Button loading>Saving</Button>
        <Button variant="success">Verified</Button>
        <Button variant="secondary" disabled>
          Locked
        </Button>
      </div>
    );
    const spinner = container.querySelector(".animate-spin");
    expect(spinner).toBeTruthy();
    expect(spinner?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByTestId("button-spinner")).toBeTruthy();
    const savingBtn = screen.getByRole("button", { name: "Saving" });
    expect(savingBtn.getAttribute("aria-busy")).toBe("true");
    const locked = screen.getByRole("button", { name: "Locked" });
    expect(locked.className).toContain("disabled:cursor-not-allowed");
    expect(locked.getAttribute("aria-disabled")).toBe("true");
  });

  it("renders EmptyState with title, description, and action", () => {
    render(
      <EmptyState
        icon={ShieldAlert}
        title="No projects or audit runs yet"
        description="Verify your first domain to run bounded non-destructive checks."
        action={<button type="button">Add project</button>}
      />
    );
    expect(screen.getByText("No projects or audit runs yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add project" })).toBeTruthy();
  });

  it("renders plain-language error boundaries without leaking internal error message on 500", () => {
    render(
      <div>
        <ErrorBoundaryPanel kind="403_rbac" requestId="req_test_403" />
        <ErrorBoundaryPanel
          kind="500_fault"
          requestId="req_test_500"
          message="SECRET_STACK_TRACE"
        />
      </div>
    );
    expect(screen.getByText("HTTP 403")).toBeTruthy();
    expect(screen.getByText("req_test_403")).toBeTruthy();
    expect(screen.queryByText("SECRET_STACK_TRACE")).toBeNull();
  });
});
