const DRAFT_PREFIX = "wa_draft_v1:";

const SENSITIVE_KEY_PATTERN = /(password|secret|token|api[_-]?key|passphrase|authorization|auth[_-]?header|bearer|cookie|credential)/i;

function isSessionStorageAvailable(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
  } catch {
    return false;
  }
}

export function stripSensitiveDraftFields<T extends Record<string, unknown>>(
  data: T
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    sanitized[key] = value;
  }
  return sanitized;
}

/**
 * Saves non-sensitive form draft fields in `sessionStorage` so a 401 expiry
 * never wipes user-entered scope/notes/URLs. Secrets/tokens/passwords are always stripped.
 */
export function saveDraft(scopeKey: string, data: Record<string, unknown>): boolean {
  if (!isSessionStorageAvailable() || !scopeKey.trim()) return false;
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      fields: stripSensitiveDraftFields(data),
    };
    window.sessionStorage.setItem(`${DRAFT_PREFIX}${scopeKey}`, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadDraft<T extends Record<string, unknown>>(
  scopeKey: string,
  maxAgeMs = 30 * 60 * 1000
): T | null {
  if (!isSessionStorageAvailable() || !scopeKey.trim()) return null;
  try {
    const raw = window.sessionStorage.getItem(`${DRAFT_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: string; fields?: unknown };
    if (!parsed || typeof parsed.fields !== "object" || parsed.fields === null) return null;
    const savedTime = parsed.savedAt ? Date.parse(parsed.savedAt) : NaN;
    if (Number.isNaN(savedTime) || Date.now() - savedTime > maxAgeMs) {
      window.sessionStorage.removeItem(`${DRAFT_PREFIX}${scopeKey}`);
      return null;
    }
    return stripSensitiveDraftFields(parsed.fields as Record<string, unknown>) as T;
  } catch {
    return null;
  }
}

export function clearDraft(scopeKey: string): void {
  if (!isSessionStorageAvailable() || !scopeKey.trim()) return;
  try {
    window.sessionStorage.removeItem(`${DRAFT_PREFIX}${scopeKey}`);
  } catch {
    // Ignore storage removal errors in restricted browsing modes.
  }
}
