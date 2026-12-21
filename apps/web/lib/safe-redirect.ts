const ALLOWED_RETURN_PREFIXES = ["/dashboard", "/workspaces", "/workspace-suspended"] as const;

/**
 * Allows only relative internal application paths to prevent open-redirect attacks.
 * Explicitly strips query parameters containing credentials (`passphrase`, `token`, `secret`, `code`).
 */
export function sanitizeReturnTo(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (/[\r\n]/.test(trimmed)) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://app.invalid");
  } catch {
    return fallback;
  }
  if (parsed.origin !== "https://app.invalid") {
    return fallback;
  }

  const allowedPrefix = ALLOWED_RETURN_PREFIXES.some(
    (prefix) => parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)
  );
  if (!allowedPrefix) {
    return fallback;
  }

  for (const sensitiveKey of ["passphrase", "token", "secret", "api_key", "password", "code"]) {
    parsed.searchParams.delete(sensitiveKey);
  }
  const search = parsed.searchParams.toString();
  return search ? `${parsed.pathname}?${search}` : parsed.pathname;
}

const TRUSTED_OAUTH_HOSTS = new Set<string>([
  "accounts.google.com",
  "github.com",
  "login.microsoftonline.com",
]);

/**
 * Validates external OAuth authorization redirect URLs before calling `window.location.href`.
 * Permits `https://` URLs targeting approved identity-provider hosts only.
 */
export function validateOAuthUrl(
  rawUrl: string | null | undefined
): { ok: true; href: string } | { ok: false; error: string } {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { ok: false, error: "Sign-in redirect URL is missing." };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "Sign-in redirect URL is malformed." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Sign-in redirect must use HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Sign-in redirect must not embed credentials." };
  }
  if (!TRUSTED_OAUTH_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { ok: false, error: "Sign-in redirect host is not on the approved identity-provider allowlist." };
  }
  return { ok: true, href: parsed.toString() };
}
