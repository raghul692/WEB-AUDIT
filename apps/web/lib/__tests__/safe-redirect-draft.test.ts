import { describe, expect, test } from "@jest/globals";
import { sanitizeReturnTo, validateOAuthUrl } from "../safe-redirect";
import { clearDraft, loadDraft, saveDraft, stripSensitiveDraftFields } from "../draft-storage";

describe("safe redirect and non-sensitive draft storage", () => {
  test("sanitizeReturnTo permits safe internal dashboard paths and strips sensitive params", () => {
    expect(sanitizeReturnTo("/dashboard/findings")).toBe("/dashboard/findings");
    expect(
      sanitizeReturnTo("/dashboard/findings?severity=high&token=secret&passphrase=abc")
    ).toBe("/dashboard/findings?severity=high");
    expect(sanitizeReturnTo("/workspaces")).toBe("/workspaces");
  });

  test("sanitizeReturnTo blocks open redirects and non-allowlisted paths", () => {
    expect(sanitizeReturnTo("https://evil.example/phish")).toBe("/dashboard");
    expect(sanitizeReturnTo("//evil.example/phish")).toBe("/dashboard");
    expect(sanitizeReturnTo("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeReturnTo("/unknown-page")).toBe("/dashboard");
    expect(sanitizeReturnTo(null)).toBe("/dashboard");
  });

  test("validateOAuthUrl allows trusted HTTPS providers only", () => {
    expect(validateOAuthUrl("https://accounts.google.com/o/oauth2/v2/auth?x=1").ok).toBe(true);
    expect(validateOAuthUrl("http://accounts.google.com/o/oauth2/v2/auth").ok).toBe(false);
    expect(validateOAuthUrl("https://evil.example/oauth").ok).toBe(false);
    expect(validateOAuthUrl("https://user:pass@accounts.google.com/auth").ok).toBe(false);
  });

  test("draft-storage saves non-sensitive fields and strips secrets", () => {
    clearDraft("scan-setup");
    const stripped = stripSensitiveDraftFields({
      targetUrl: "https://example.com",
      excludedPaths: "/admin/*",
      password: "secret",
      api_key: "wa_live_123",
      authHeaderValue: "Bearer abc",
      passphrase: "xyz",
      token: "tok",
    });
    expect(stripped).toEqual({
      targetUrl: "https://example.com",
      excludedPaths: "/admin/*",
    });

    expect(
      saveDraft("scan-setup", {
        targetUrl: "https://example.com",
        password: "never-store-this",
      })
    ).toBe(true);
    expect(loadDraft<Record<string, unknown>>("scan-setup")).toEqual({
      targetUrl: "https://example.com",
    });
    clearDraft("scan-setup");
    expect(loadDraft("scan-setup")).toBeNull();
  });
});
