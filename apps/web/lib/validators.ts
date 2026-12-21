import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().email("Enter a valid work email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  workspace_name: z.string().min(1, "Workspace name is required").max(255),
  workspace_slug: z
    .string()
    .min(2, "Slug must be at least 2 characters")
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only"),
});

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const quickUrlSchema = z.object({
  url: z
    .string()
    .trim()
    .min(3, "Enter a website URL (e.g. https://example.com)")
    .transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
    .refine((v) => {
      try {
        const u = new URL(v);
        return (u.protocol === "http:" || u.protocol === "https:") && u.hostname.includes(".");
      } catch {
        return false;
      }
    }, "Enter a valid public website URL (e.g. https://example.com)"),
});

function isPrivateOrReservedIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if ([a, b, c, d].some((oct) => oct > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIPv6(host: string): boolean {
  if (!host.includes(":")) return false;
  if (host === "::1" || host === "::") return true;
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe8") || host.startsWith("fe9") || host.startsWith("fea") || host.startsWith("feb")) {
    return true;
  }
  if (host.startsWith("::ffff:")) {
    const tail = host.slice(7);
    if (isPrivateOrReservedIPv4(tail)) return true;
    const hexPair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(tail);
    if (hexPair) {
      const hi = parseInt(hexPair[1], 16);
      const lo = parseInt(hexPair[2], 16);
      const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateOrReservedIPv4(ipv4);
    }
    return true;
  }
  return false;
}

// Note: Client-side SSRF URL validation is UX preflight only; server-side DNS resolution and redirect egress checks remain authoritative.
export function validateWebhookUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter a webhook endpoint URL." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid HTTPS URL (e.g. https://hooks.example.com/events)." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook endpoints must use https://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Embedded URL credentials are not permitted." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!host) {
    return { ok: false, error: "Webhook URL must include a valid public hostname." };
  }
  if (host === "localhost" || host.endsWith(".localhost")) {
    return { ok: false, error: "Loopback and localhost webhook destinations are blocked by SSRF policy." };
  }
  if (isPrivateOrReservedIPv4(host) || isBlockedIPv6(host)) {
    return { ok: false, error: "Private, loopback, or metadata IP addresses are blocked by SSRF policy." };
  }

  return { ok: true, url: parsed };
}

export function validateIndianGstin(gstin: string): boolean {
  const normalized = gstin.trim().toUpperCase();
  if (!normalized) return false;
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(normalized);
}

export const targetSchema = z.object({
  project_id: z.string().uuid(),
  domain: z.string().min(1).max(255),
  url: z.string().url(),
});

export const scanSchema = z.object({
  project_id: z.string().uuid(),
  target_id: z.string().uuid(),
  profile_id: z.string().uuid().optional(),
  mode: z.enum(["public", "deep"]).default("public"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type TargetInput = z.infer<typeof targetSchema>;
export type ScanInput = z.infer<typeof scanSchema>;
