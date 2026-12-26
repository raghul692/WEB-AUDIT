export const ROLES = {
  OWNER: "owner",
  ADMIN: "admin",
  ANALYST: "analyst",
  DEVELOPER: "developer",
  VIEWER: "viewer",
} as const;

const LEGACY_TOKEN_KEY = "wa_access_token";
const WORKSPACE_KEY = "wa_workspace_id";
const CSRF_COOKIE_NAME = "wa_csrf";

export function purgeLegacyStoredToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LEGACY_TOKEN_KEY);
}

export function clearStoredAuth(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LEGACY_TOKEN_KEY);
  window.localStorage.removeItem(WORKSPACE_KEY);
}

export function getCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${CSRF_COOKIE_NAME}=([^;]+)`));
  return match && match[1] ? decodeURIComponent(match[1]) : null;
}

export function hasSessionCookie(): boolean {
  return Boolean(getCsrfToken());
}

export function getStoredWorkspaceId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(WORKSPACE_KEY);
}

export function setStoredWorkspaceId(workspaceId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(WORKSPACE_KEY, workspaceId);
}

export function hasRole(userRole: string, allowedRoles: string[]): boolean {
  return allowedRoles.includes(userRole);
}
