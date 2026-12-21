import { describe, it, expect } from "@jest/globals";
import { validateWebhookUrl, validateIndianGstin } from "@/lib/validators";

describe("validateWebhookUrl (client-side SSRF preflight)", () => {
  it("allows valid HTTPS URLs including path segments with IP-like numbers and public 172.x bounds", () => {
    expect(validateWebhookUrl("https://hooks.veridian.dev/v10.0.1/events").ok).toBe(true);
    expect(validateWebhookUrl("https://172.15.255.255/hook").ok).toBe(true);
    expect(validateWebhookUrl("https://172.32.0.1/hook").ok).toBe(true);
  });

  it("rejects non-HTTPS schemes, embedded credentials, localhost, RFC1918, loopback, and metadata IPs", () => {
    const blocked = [
      "http://hooks.veridian.dev/events",
      "https://localhost/hook",
      "https://localhost./hook",
      "https://127.0.0.1/hook",
      "https://0.0.0.0/hook",
      "https://10.0.0.5/hook",
      "https://172.16.0.1/hook",
      "https://172.31.255.254/hook",
      "https://192.168.1.1/hook",
      "https://169.254.169.254/latest",
      "https://[::1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://[fd00::1]/hook",
      "https://[fe80::1]/hook",
      "https://user:pass@hooks.veridian.dev/hook",
    ];
    for (const candidate of blocked) {
      const res = validateWebhookUrl(candidate);
      expect(res.ok).toBe(false);
    }
  });
});

describe("validateIndianGstin", () => {
  it("validates strict 15-char uppercase Indian GSTIN format", () => {
    expect(validateIndianGstin("29ABCDE1234F1Z5")).toBe(true);
    expect(validateIndianGstin("  29abcde1234f1z5  ")).toBe(true);
    expect(validateIndianGstin("INVALID")).toBe(false);
    expect(validateIndianGstin("")).toBe(false);
  });
});
