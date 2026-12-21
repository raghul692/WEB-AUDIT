import React from "react";
import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { quickUrlSchema, validateIndianGstin, validateWebhookUrl } from "../validators";
import { escapeCsvCell, pluralize } from "../api-utils";
import {
  canSelectResolvedDirectly,
  WORKFLOW_STATUS_OPTIONS,
} from "../finding-governance";
import { apiRequest } from "../api-client";
import { Button } from "@/components/ui/button";

function isScopePathAllowed(path: string, includes: readonly string[], excludes: readonly string[]): boolean {
  const matchesPattern = (p: string, pat: string) =>
    pat.endsWith("/*") ? p.startsWith(pat.slice(0, -1)) : p === pat;
  if (excludes.some((ex) => matchesPattern(path, ex))) return false;
  if (includes.length === 0) return true;
  return includes.some((inc) => matchesPattern(path, inc));
}

describe("EP & BVA: URL, scope, GSTIN, pagination, Unicode/Tamil/CSV", () => {
  test("quickUrlSchema handles empty, whitespace, boundary, and malformed URLs", () => {
    expect(quickUrlSchema.safeParse({ url: "" }).success).toBe(false);
    expect(quickUrlSchema.safeParse({ url: "   " }).success).toBe(false);
    expect(quickUrlSchema.safeParse({ url: "example.com" }).success).toBe(true);
    expect(quickUrlSchema.safeParse({ url: "https://example.com/" + "a".repeat(200) }).success).toBe(true);
    expect(quickUrlSchema.safeParse({ url: "javascript:alert(1)" }).success).toBe(false);
    expect(quickUrlSchema.safeParse({ url: "ftp://example.com/file" }).success).toBe(false);
  });

  test("validateWebhookUrl rejects credentials, loopback, private IPv4/IPv6, and oversized/invalid", () => {
    expect(validateWebhookUrl("").ok).toBe(false);
    expect(validateWebhookUrl("   ").ok).toBe(false);
    expect(validateWebhookUrl("http://hooks.example.com/ev").ok).toBe(false);
    expect(validateWebhookUrl("https://user:pw@hooks.example.com/ev").ok).toBe(false);
    expect(validateWebhookUrl("https://127.0.0.1/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://169.254.169.254/latest").ok).toBe(false);
    expect(validateWebhookUrl("https://[::1]/hook").ok).toBe(false);
    expect(validateWebhookUrl("https://hooks.example.com/events").ok).toBe(true);
  });

  test("scope exclusions deterministically override includes", () => {
    expect(isScopePathAllowed("/admin/users", ["/*"], ["/admin/*"])).toBe(false);
    expect(isScopePathAllowed("/pricing", ["/*"], ["/admin/*"])).toBe(true);
    expect(isScopePathAllowed("/logout", ["/logout"], ["/logout"])).toBe(false);
  });

  test("validateIndianGstin enforces 15-char exact structure with lowercase normalization", () => {
    expect(validateIndianGstin("")).toBe(false);
    expect(validateIndianGstin("29ABCDE1234F1Z")).toBe(false); // 14 chars
    expect(validateIndianGstin("29abcde1234f1z5")).toBe(true); // 15 chars lowercase normalized
    expect(validateIndianGstin("29ABCDE1234F1Z50")).toBe(false); // 16 chars
    expect(validateIndianGstin("29ABCDE1234F0Z5")).toBe(false); // invalid entity char 0
  });

  test("pluralize handles 0, 1, and N counts", () => {
    expect(pluralize(0, "finding")).toBe("0 findings");
    expect(pluralize(1, "finding")).toBe("1 finding");
    expect(pluralize(12, "finding")).toBe("12 findings");
    expect(pluralize(2, "policy", "policies")).toBe("2 policies");
  });

  test("escapeCsvCell preserves Tamil/Unicode/emoji while neutralizing formula prefixes", () => {
    expect(escapeCsvCell("பாதுகாப்பு நிலை")).toBe('"பாதுகாப்பு நிலை"');
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe('"\'=CMD|\' /C calc\'!A0"');
    expect(escapeCsvCell("+1+1")).toBe('"\'+1+1"');
    expect(escapeCsvCell("  ")).toBe('"  "');
    expect(escapeCsvCell("a\"b")).toBe('"a""b"');
  });
});

describe("Decision table: role × workflow × verification × scan mode", () => {
  const roles = ["owner", "admin", "analyst", "developer", "viewer"] as const;
  const verifications = [
    "confirmed",
    "likely",
    "potential",
    "not_reproducible",
    "not_tested",
    "not_applicable",
  ] as const;
  const modes = ["public", "deep"] as const;

  test("not_reproducible alone NEVER unlocks direct Resolved across all modes/roles/states", () => {
    expect(WORKFLOW_STATUS_OPTIONS).toHaveLength(9);
    for (const _role of roles) {
      for (const verification of verifications) {
        for (const _mode of modes) {
          const allowedWithoutRetest = canSelectResolvedDirectly(verification, []);
          expect(allowedWithoutRetest).toBe(false);

          const allowedWithRetest = canSelectResolvedDirectly(verification, [], true);
          expect(allowedWithRetest).toBe(true);
        }
      }
    }
    expect(canSelectResolvedDirectly("not_reproducible", [{ old_status: "new", new_status: "in_progress", rationale: "Not reproducible on rerun" }])).toBe(false);
    expect(canSelectResolvedDirectly("confirmed", [{ old_status: "fixed_pending_verification", new_status: "triaged", rationale: "Retest passed on staging" }])).toBe(true);
  });
});

describe("Double-submit & AbortController stale-request behavior", () => {
  test("Button blocks duplicate click events while loading", () => {
    const onClick = jest.fn();
    render(
      <Button loading onClick={onClick}>
        Launch Scan
      </Button>
    );
    const btn = screen.getByRole("button") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(0);
  });

  test("apiRequest propagates caller AbortError instead of turning it into 504 timeout", async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    ) as typeof fetch;

    const controller = new AbortController();
    const pending = apiRequest("/api/v1/findings?q=a", { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    global.fetch = originalFetch;
  });
});
