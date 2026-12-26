import { describe, expect, jest, test } from "@jest/globals";
import { apiRequest } from "../api-client";
import { computeEngineExecutionCoverage } from "../scoring";

describe("cookie + CSRF auth and silent token refresh", () => {
  test("apiRequest purges legacy wa_access_token, sends X-CSRF-Token on POST, and silently refreshes on 401", async () => {
    window.localStorage.setItem("wa_access_token", "legacy-jwt-should-be-purged");
    Object.defineProperty(document, "cookie", {
      writable: true,
      value: "wa_csrf=csrf-token-123",
    });

    const calls: { url: string; headers: Record<string, string>; method: string }[] = [];
    const originalFetch = global.fetch;

    const mockResp = (status: number, body: unknown) =>
      ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => "application/json" },
        json: async () => body,
      }) as unknown as Response;

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      const hdrs = (init?.headers || {}) as Record<string, string>;
      calls.push({ url, headers: hdrs, method });

      if (url === "/api/v1/projects" && calls.filter((c) => c.url === "/api/v1/projects").length === 1) {
        return mockResp(401, { detail: "Expired" });
      }
      if (url === "/api/v1/auth/refresh") {
        Object.defineProperty(document, "cookie", {
          writable: true,
          value: "wa_csrf=csrf-token-rotated",
        });
        return mockResp(200, { access_token: "new", refresh_token: "new-r" });
      }
      return mockResp(201, { id: "proj-1" });
    }) as typeof fetch;

    try {
      const res = await apiRequest("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({ name: "Demo" }),
      });

      expect(res.status).toBe(201);
      expect(window.localStorage.getItem("wa_access_token")).toBeNull();
      expect(calls).toHaveLength(3);
      expect(calls[0].headers["Authorization"]).toBeUndefined();
      expect(calls[0].headers["X-CSRF-Token"]).toBe("csrf-token-123");
      expect(calls[1].url).toBe("/api/v1/auth/refresh");
      expect(calls[1].headers["X-CSRF-Token"]).toBe("csrf-token-123");
      expect(calls[2].url).toBe("/api/v1/projects");
      expect(calls[2].headers["X-CSRF-Token"]).toBe("csrf-token-rotated");
    } finally {
      global.fetch = originalFetch;
    }
  });

  test("computeEngineExecutionCoverage excludes failed and not_tested engines from completed count", () => {
    const cov = computeEngineExecutionCoverage([
      { status: "completed" },
      { status: "completed" },
      { status: "failed" },
      { status: "not_tested" },
      { status: "not_applicable" },
    ]);
    expect(cov.completedApplicable).toBe(2);
    expect(cov.plannedApplicable).toBe(4);
    expect(cov.failed).toBe(1);
    expect(cov.notTested).toBe(1);
    expect(cov.percent).toBe(50);
  });
});
