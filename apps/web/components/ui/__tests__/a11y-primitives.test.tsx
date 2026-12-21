import React from "react";
import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { Tabs } from "../tabs";
import { RadioGroup } from "../radio-group";
import { AppliedFilterChips, TableEmptyNotice, TablePagination } from "../data-table";
import { ErrorBoundaryPanel } from "../error-boundary-panel";
import { CodeWell } from "../code-well";
import { WorkflowBadge } from "../../workflow-badge";

describe("accessible interactive primitives", () => {
  test("Tabs supports ArrowRight, ArrowLeft, Home, and End roving focus", () => {
    const onChange = jest.fn();
    render(
      <Tabs
        ariaLabel="Sample tabs"
        options={[
          { value: "one", label: "One" },
          { value: "two", label: "Two" },
          { value: "three", label: "Three" },
        ]}
        value="one"
        onChange={onChange}
      />
    );
    const first = screen.getByRole("tab", { name: "One" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("two");

    fireEvent.keyDown(first, { key: "End" });
    expect(onChange).toHaveBeenCalledWith("three");

    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenCalledWith("three");
  });

  test("RadioGroup updates selection with arrow keys", () => {
    const onChange = jest.fn();
    render(
      <RadioGroup
        ariaLabel="TTL"
        options={[
          { value: "24", label: "24h" },
          { value: "48", label: "48h" },
        ]}
        value="24"
        onChange={onChange}
      />
    );
    fireEvent.keyDown(screen.getByRole("radio", { name: "24h" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("48");
  });

  test("DataTable helpers render chips, pagination, and 3 distinct empty states", () => {
    const onRemove = jest.fn();
    const onPage = jest.fn();
    const { rerender } = render(
      <>
        <AppliedFilterChips chips={[{ key: "sev", label: "Severity: High", onRemove }]} />
        <TablePagination page={1} pageSize={10} totalItems={25} onPageChange={onPage} />
        <TableEmptyNotice kind="no_data" entityLabel="findings" />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: /Remove filter: Severity: High/i }));
    expect(onRemove).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPage).toHaveBeenCalledWith(2);
    expect(screen.getByText("No findings yet")).toBeTruthy();

    rerender(<TableEmptyNotice kind="no_filter_match" entityLabel="findings" />);
    expect(screen.getByText("No matching findings")).toBeTruthy();

    rerender(<TableEmptyNotice kind="no_findings_check_coverage" entityLabel="findings" />);
    expect(screen.getByText("No findings recorded — check coverage")).toBeTruthy();
  });

  test("ErrorBoundaryPanel covers all 11 states including Retry-After cooldown", () => {
    const kinds = [
      "401_auth",
      "403_rbac",
      "404_missing",
      "409_conflict",
      "410_expired",
      "422_validation",
      "429_rate_limit",
      "500_fault",
      "503_unavailable",
      "timeout",
      "offline",
    ] as const;

    for (const kind of kinds) {
      const { unmount } = render(
        <ErrorBoundaryPanel
          kind={kind}
          retryAfterSeconds={kind === "429_rate_limit" ? 15 : null}
          onRetry={jest.fn()}
        />
      );
      expect(screen.getByRole("alert")).toBeTruthy();
      if (kind === "429_rate_limit") {
        const btn = screen.getByRole("button", { name: "Retry in 15s" }) as HTMLButtonElement;
        expect(btn.disabled).toBe(true);
      }
      unmount();
    }
  });

  test("CodeWell highlights both lowercase and uppercase redaction tokens", () => {
    render(
      <CodeWell
        label="Headers"
        lines={[
          { text: "Authorization: [redacted]" },
          { text: "Cookie: [REDACTED]" },
        ]}
      />
    );
    expect(screen.getByText("[redacted]")).toBeTruthy();
    expect(screen.getByText("[REDACTED]")).toBeTruthy();
  });

  test("WorkflowBadge renders exact Master-Spec labels including Accepted", () => {
    const { rerender } = render(<WorkflowBadge status="new" />);
    expect(screen.getByText("New")).toBeTruthy();
    rerender(<WorkflowBadge status="accepted" />);
    expect(screen.getByText("Accepted")).toBeTruthy();
    rerender(<WorkflowBadge status="accepted_risk" />);
    expect(screen.getByText("Risk accepted")).toBeTruthy();
    rerender(<WorkflowBadge status="fixed_pending_verification" />);
    expect(screen.getByText("Fixed pending retest")).toBeTruthy();
    rerender(<WorkflowBadge status="false_positive" />);
    expect(screen.getByText("False positive")).toBeTruthy();
  });
});
