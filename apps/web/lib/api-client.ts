import { clearStoredAuth, getCsrfToken, getStoredWorkspaceId, purgeLegacyStoredToken } from "./auth";

export interface ApiFieldError {
  field: string;
  message: string;
  type?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  detail: string;
  retryAfterSeconds: number | null;
  fieldErrors: ApiFieldError[];

  constructor(
    status: number,
    code: string,
    detail: string,
    retryAfterSeconds: number | null = null,
    fieldErrors: ApiFieldError[] = []
  ) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.retryAfterSeconds = retryAfterSeconds;
    this.fieldErrors = fieldErrors;
  }
}

export function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Number(trimmed));
  }
  const targetMs = Date.parse(trimmed);
  if (Number.isNaN(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
}

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
  heavy?: boolean;
  skipAuthRedirect?: boolean;
}

const RETRY_STATUSES = new Set([502, 503, 504]);
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const NO_REFRESH_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
  "/api/v1/auth/google/callback",
]);

let refreshInFlight: Promise<boolean> | null = null;

function resolveTimeoutMs(options: ApiRequestOptions): number {
  if (typeof options.timeoutMs === "number") return options.timeoutMs;
  if (options.heavy) return 90_000;
  const method = (options.method || "GET").toUpperCase();
  return method === "GET" ? 30_000 : 90_000;
}

export function extractFieldErrors(body: unknown): ApiFieldError[] {
  if (typeof body !== "object" || body === null) return [];
  const raw = (body as Record<string, unknown>).field_errors;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => ({
      field: String(item.field || "request"),
      message: String(item.message || "Invalid value"),
      type: item.type ? String(item.type) : undefined,
    }));
}

function mapFriendlyHttpError(
  status: number,
  rawDetail?: unknown,
  fieldErrors: ApiFieldError[] = []
): { code: string; message: string } {
  if (status === 504 || status === 502 || status === 503) {
    return {
      code: `HTTP_${status}`,
      message:
        "The backend gateway timed out or is momentarily busy. Background tasks continue processing—please retry in a moment.",
    };
  }
  if (status === 401) {
    return { code: "UNAUTHORIZED", message: "Your session expired. Please sign in again." };
  }
  if (status === 403) {
    return {
      code: "FORBIDDEN",
      message:
        typeof rawDetail === "string" ? rawDetail : "Permission denied or verified domain ownership required.",
    };
  }
  if (fieldErrors.length > 0) {
    const first = fieldErrors[0];
    const cleanMsg = first.message.replace(/^Value error,\s*/i, "").trim();
    return {
      code: "VALIDATION_ERROR",
      message: first.field && first.field !== "request" ? `${first.field}: ${cleanMsg}` : cleanMsg,
    };
  }
  if (typeof rawDetail === "object" && rawDetail !== null) {
    const rec = rawDetail as Record<string, unknown>;
    return {
      code: String(rec.code || `HTTP_${status}`),
      message: String(rec.message || rec.detail || `Request failed with HTTP ${status}`),
    };
  }
  if (typeof rawDetail === "string" && rawDetail.trim()) {
    return { code: `HTTP_${status}`, message: rawDetail.trim() };
  }
  return { code: `HTTP_${status}`, message: `Request failed (HTTP ${status})` };
}

export async function parseErrorResponse(response: Response): Promise<ApiError> {
  const retryAfterSeconds =
    response.status === 429 ? parseRetryAfter(response.headers.get("retry-after")) : null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const body = await response.json().catch(() => ({}));
    const fieldErrors = extractFieldErrors(body);
    const rawDetail =
      (body as Record<string, unknown>).detail ??
      (body as Record<string, unknown>).message ??
      body;
    const mapped = mapFriendlyHttpError(response.status, rawDetail, fieldErrors);
    return new ApiError(response.status, mapped.code, mapped.message, retryAfterSeconds, fieldErrors);
  }
  const text = await response.text().catch(() => "");
  const isHtmlGatewayError = text.includes("<html") || response.status >= 502;
  const mapped = mapFriendlyHttpError(response.status, isHtmlGatewayError ? undefined : text);
  return new ApiError(response.status, mapped.code, mapped.message, retryAfterSeconds);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createCombinedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal | null
): { signal: AbortSignal; cleanup: () => void; didTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

function buildRequestHeaders(
  method: string,
  fetchOpts: RequestInit
): Record<string, string> {
  const headers: Record<string, string> = {
    ...(fetchOpts.headers as Record<string, string> | undefined),
  };

  if (!(fetchOpts.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const workspaceId = getStoredWorkspaceId();
  if (workspaceId && !headers["X-Workspace-ID"]) {
    headers["X-Workspace-ID"] = workspaceId;
  }

  if (
    MUTATING_METHODS.has(method) &&
    !headers["X-CSRF-Token"] &&
    !headers["Authorization"] &&
    !headers["X-API-Key"]
  ) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }
  }
  return headers;
}

function shouldAttemptSilentRefresh(path: string, skipAuthRedirect?: boolean): boolean {
  if (skipAuthRedirect) return false;
  const normalizedPath = path.split("?", 1)[0];
  return !NO_REFRESH_PATHS.has(normalizedPath);
}

async function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = (async () => {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) {
        headers["X-CSRF-Token"] = csrf;
      }
      const res = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        credentials: "include",
        headers,
        body: "{}",
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function redirectToLoginOnDashboard(): void {
  if (typeof window === "undefined") return;
  clearStoredAuth();
  if (window.location.pathname.startsWith("/dashboard")) {
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.replace(`/login?returnTo=${returnTo}`);
  }
}

export async function apiRequest(
  path: string,
  options: ApiRequestOptions = {}
): Promise<Response> {
  purgeLegacyStoredToken();
  const { timeoutMs: _t, heavy: _h, skipAuthRedirect, ...fetchOpts } = options;
  const method = (fetchOpts.method || "GET").toUpperCase();
  const maxAttempts = method === "GET" ? 3 : 1;
  const effectiveTimeout = resolveTimeoutMs(options);

  let lastError: unknown;
  let refreshedOnce = false;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const headers = buildRequestHeaders(method, fetchOpts);
    const combined = createCombinedSignal(effectiveTimeout, fetchOpts.signal);

    try {
      const response = await fetch(path, {
        ...fetchOpts,
        method,
        credentials: "include",
        headers,
        signal: combined.signal,
      });
      combined.cleanup();

      if (response.status === 401 && !refreshedOnce && shouldAttemptSilentRefresh(path, skipAuthRedirect)) {
        refreshedOnce = true;
        const refreshed = await tryRefreshSession();
        if (refreshed) {
          const retryHeaders = buildRequestHeaders(method, fetchOpts);
          const retrySignal = createCombinedSignal(effectiveTimeout, fetchOpts.signal);
          try {
            const retryRes = await fetch(path, {
              ...fetchOpts,
              method,
              credentials: "include",
              headers: retryHeaders,
              signal: retrySignal.signal,
            });
            retrySignal.cleanup();
            if (retryRes.status === 401 && !skipAuthRedirect) {
              redirectToLoginOnDashboard();
            }
            return retryRes;
          } catch (retryErr) {
            retrySignal.cleanup();
            throw retryErr;
          }
        }
        redirectToLoginOnDashboard();
        return response;
      }

      if (response.status === 401 && !skipAuthRedirect) {
        clearStoredAuth();
      }

      if (RETRY_STATUSES.has(response.status) && attempt < maxAttempts - 1) {
        const delayMs = 350 * 2 ** attempt;
        await sleep(delayMs);
        continue;
      }

      return response;
    } catch (err) {
      combined.cleanup();
      lastError = err;
      const isAbort = err instanceof Error && err.name === "AbortError";

      if (isAbort && !combined.didTimeout()) {
        throw err;
      }

      if (isAbort) {
        lastError = new ApiError(
          504,
          "CLIENT_TIMEOUT",
          "Request exceeded the response window. Long-running audits execute asynchronously—check Scan Detail."
        );
      }
      if (attempt < maxAttempts - 1) {
        await sleep(350 * 2 ** attempt);
        continue;
      }
      throw lastError instanceof ApiError
        ? lastError
        : new ApiError(503, "NETWORK_ERROR", "Unable to reach the audit API service. Check network connectivity.");
    }
  }

  throw lastError;
}

export async function apiJson<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const response = await apiRequest(path, options);
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return response.json();
}
