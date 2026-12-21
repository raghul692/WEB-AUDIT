import { clearStoredAuth, getStoredToken, getStoredWorkspaceId } from "./auth";

export class ApiError extends Error {
  status: number;
  code: string;
  detail: string;
  retryAfterSeconds: number | null;

  constructor(
    status: number,
    code: string,
    detail: string,
    retryAfterSeconds: number | null = null
  ) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.retryAfterSeconds = retryAfterSeconds;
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

function resolveTimeoutMs(options: ApiRequestOptions): number {
  if (typeof options.timeoutMs === "number") return options.timeoutMs;
  if (options.heavy) return 90_000;
  const method = (options.method || "GET").toUpperCase();
  return method === "GET" ? 30_000 : 90_000;
}

function mapFriendlyHttpError(status: number, rawDetail?: unknown): { code: string; message: string } {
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

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const retryAfterSeconds =
    response.status === 429 ? parseRetryAfter(response.headers.get("retry-after")) : null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const body = await response.json().catch(() => ({}));
    const rawDetail =
      (body as Record<string, unknown>).detail ??
      (body as Record<string, unknown>).message ??
      body;
    const mapped = mapFriendlyHttpError(response.status, rawDetail);
    return new ApiError(response.status, mapped.code, mapped.message, retryAfterSeconds);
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

export async function apiRequest(
  path: string,
  options: ApiRequestOptions = {}
): Promise<Response> {
  const { timeoutMs: _t, heavy: _h, skipAuthRedirect, ...fetchOpts } = options;
  const headers: Record<string, string> = {
    ...(fetchOpts.headers as Record<string, string> | undefined),
  };

  if (!(fetchOpts.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const token = getStoredToken();
  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const workspaceId = getStoredWorkspaceId();
  if (workspaceId && !headers["X-Workspace-ID"]) {
    headers["X-Workspace-ID"] = workspaceId;
  }

  const method = (fetchOpts.method || "GET").toUpperCase();
  if (
    typeof document !== "undefined" &&
    ["POST", "PUT", "PATCH", "DELETE"].includes(method) &&
    !headers["X-CSRF-Token"] &&
    !headers["Authorization"] &&
    !headers["X-API-Key"]
  ) {
    const match = document.cookie.match(/(?:^|;\s*)wa_csrf=([^;]+)/);
    if (match && match[1]) {
      headers["X-CSRF-Token"] = decodeURIComponent(match[1]);
    }
  }
  const maxAttempts = method === "GET" ? 3 : 1;
  const effectiveTimeout = resolveTimeoutMs(options);

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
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

      if (response.status === 401 && !skipAuthRedirect && typeof window !== "undefined") {
        if (window.location.pathname.startsWith("/dashboard")) {
          clearStoredAuth();
        }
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
