import { describe, expect, jest, test } from "@jest/globals";
import { AUDIT_ENGINES, resolveEngineDefinition } from "../engines";
import {
  formatCheckState,
  formatCurrencyInr,
  formatDnsMethod,
  formatEngineName,
  formatScanStatus,
  formatStopReason,
} from "../api-utils";
import { parseRetryAfter } from "../api-client";
import { COPY_FAILED_MESSAGE, copyTextSafe } from "../clipboard";
import { downloadBlobSafe } from "../download";

describe("engines catalog, formatters, Retry-After, clipboard & download", () => {
  test("defines exactly 15 unique canonical audit engines", () => {
    expect(AUDIT_ENGINES).toHaveLength(15);
    const ids = new Set(AUDIT_ENGINES.map((e) => e.id));
    expect(ids.size).toBe(15);
    expect(resolveEngineDefinition("db_rls")?.id).toBe("db_security");
  });

  test("formats snake_case keys cleanly without CSS capitalize bugs", () => {
    expect(formatEngineName("db_rls")).toBe("Database RLS & Access");
    expect(formatDnsMethod("dns_txt")).toBe("DNS TXT ownership");
    expect(formatScanStatus("completed_with_warnings")).toBe("Completed with warnings");
    expect(formatCheckState("not_applicable")).toBe("Not applicable");
    expect(formatStopReason("target_refusal_429")).toBe("Target refusal (HTTP 429)");
    expect(formatCurrencyInr(17582)).toContain("17,582");
  });

  test("parseRetryAfter handles numeric seconds and HTTP-date headers", () => {
    expect(parseRetryAfter("12")).toBe(12);
    expect(parseRetryAfter("invalid")).toBeNull();
    expect(parseRetryAfter(null)).toBeNull();
    const future = new Date(Date.now() + 5000).toUTCString();
    const parsed = parseRetryAfter(future);
    expect(parsed).not.toBeNull();
    expect((parsed ?? 0) >= 1).toBe(true);
  });

  test("copyTextSafe never throws when clipboard API rejects or is unavailable", async () => {
    const original = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: jest.fn<() => Promise<void>>().mockRejectedValue(new Error("Denied")) },
      configurable: true,
    });
    const failed = await copyTextSafe("abc");
    expect(failed.ok).toBe(false);
    expect(failed.message).toBe(COPY_FAILED_MESSAGE);

    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: jest.fn<() => Promise<void>>().mockResolvedValue(undefined) },
      configurable: true,
    });
    const ok = await copyTextSafe("abc");
    expect(ok.ok).toBe(true);

    Object.defineProperty(navigator, "clipboard", { value: original, configurable: true });
  });

  test("downloadBlobSafe defers URL.revokeObjectURL via timer", () => {
    jest.useFakeTimers();
    const createSpy = jest.fn(() => "blob:mock-url");
    const revokeSpy = jest.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createSpy, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeSpy, configurable: true });

    const blob = new Blob(["hello"], { type: "text/plain" });
    downloadBlobSafe(blob, "test.txt", 1000);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1000);
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-url");
    jest.useRealTimers();
  });
});
