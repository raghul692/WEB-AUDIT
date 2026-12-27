import { describe, expect, it } from "@jest/globals";
import {
  escapeCsvCell,
  formatCheckState,
  formatDateShort,
  formatDateUtc,
  formatEngineName,
  formatEngineOutcome,
  normalizeList,
  pluralize,
} from "@/lib/api-utils";

describe("api-utils", () => {
  it("normalizes arrays, { items }, and { data } envelopes", () => {
    expect(normalizeList<number>([1, 2])).toEqual([1, 2]);
    expect(normalizeList<{ id: string }>({ items: [{ id: "a" }] })).toEqual([{ id: "a" }]);
    expect(normalizeList<{ id: string }>({ data: [{ id: "b" }] })).toEqual([{ id: "b" }]);
  });

  it("throws explicitly on unexpected non-list payloads", () => {
    expect(() => normalizeList(null)).toThrow();
    expect(() => normalizeList("bad")).toThrow();
    expect(() => normalizeList({ status: "ok" })).toThrow();
  });

  it("maps engine keys to human-readable titles with fallback", () => {
    expect(formatEngineName("http_headers")).toBe("HTTP Security Headers");
    expect(formatEngineName("session_audit")).toBe("Session & Cookie Audit");
    expect(formatEngineName("tls_probe")).toBe("TLS & Cipher Suite");
    expect(formatEngineName("api_cors")).toBe("CORS & Origin Policy");
    expect(formatEngineName("quality_axe")).toBe("Accessibility Checks");
    expect(formatEngineName("axe")).toBe("Accessibility (Offline axe-core)");
    expect(formatEngineName("lighthouse")).toBe("Chromium Lab Core Web Vitals (PerformanceObserver)");
    expect(formatEngineName("zap_nuclei")).toBe("Passive Security & Exposure");
    expect(formatEngineName("tls_inspector")).toBe("TLS Inspector");
    expect(formatEngineName("owasp_passive")).toBe("OWASP Passive");
    expect(formatEngineName("graphql_probe")).toBe("GraphQL Probe");
    expect(formatEngineName("custom_header_check")).toBe("Custom Header Check");
  });

  it("formats dates explicitly in UTC and returns N/A for invalid inputs", () => {
    expect(formatDateUtc("2026-12-19T14:05:00Z")).toBe("2026-12-19 14:05 UTC");
    expect(formatDateUtc(null)).toBe("N/A");
    expect(formatDateUtc("not-a-date")).toBe("N/A");
    expect(formatDateShort("2026-12-19T14:05:00Z")).toContain("UTC");
    expect(formatDateShort(undefined)).toBe("N/A");
  });

  it("escapes CSV formula injection prefixes and embedded quotes", () => {
    expect(escapeCsvCell("=cmd|'/C calc'!A0")).toBe(`"'=cmd|'/C calc'!A0"`);
    expect(escapeCsvCell("+1+2")).toBe(`"'+1+2"`);
    expect(escapeCsvCell("-10")).toBe(`"'-10"`);
    expect(escapeCsvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(escapeCsvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(escapeCsvCell("\rSUM(A1)")).toBe(`"'\rSUM(A1)"`);
    expect(escapeCsvCell('He said "hi"')).toBe(`"He said ""hi"""`);
    expect(escapeCsvCell(null)).toBe(`""`);
  });

  it("pluralizes nouns accurately", () => {
    expect(pluralize(1, "check")).toBe("1 check");
    expect(pluralize(0, "check")).toBe("0 checks");
    expect(pluralize(3, "check")).toBe("3 checks");
    expect(pluralize(2, "policy", "policies")).toBe("2 policies");
  });

  it("maps completed engine state honestly based on findings count", () => {
    expect(formatCheckState("completed")).toBe("Completed");
    expect(formatEngineOutcome("completed", 0)).toBe("Passed");
    expect(formatEngineOutcome("completed", 3)).toBe("Findings detected");
    expect(formatEngineOutcome("not_tested", 0)).toBe("Not tested");
    expect(formatEngineOutcome("failed", 0)).toBe("Failed");
  });
});
