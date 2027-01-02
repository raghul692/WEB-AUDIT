"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { apiJson } from "@/lib/api-client";

export interface AuthUser {
  id: string;
  email: string;
  display_name?: string | null;
  role: string;
  is_platform_admin?: boolean;
  scan_deep_enabled?: boolean;
  workspace_id: string;
  workspace_name: string;
  workspace_slug: string;
  workspace_data_region?: string;
  workspace_require_mfa?: boolean;
  workspace_enforce_sso?: boolean;
  email_verified?: boolean;
  mfa_enabled?: boolean;
  preferences?: Record<string, unknown>;
}

export interface AuthUserContextValue {
  readonly user: AuthUser | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly isProvided: boolean;
  readonly refreshUser: () => Promise<AuthUser | null>;
  readonly setUserData: (next: AuthUser | null) => void;
}

const DEFAULT_CONTEXT: AuthUserContextValue = {
  user: null,
  loading: false,
  error: null,
  isProvided: false,
  refreshUser: async () => apiJson<AuthUser>("/api/v1/auth/me"),
  setUserData: () => {},
};

const AuthUserContext = createContext<AuthUserContextValue>(DEFAULT_CONTEXT);

export interface AuthUserProviderProps {
  readonly value?: Omit<AuthUserContextValue, "isProvided">;
  readonly initialUser?: AuthUser | null;
  readonly children: React.ReactNode;
}

export function AuthUserProvider({
  value,
  initialUser = null,
  children,
}: AuthUserProviderProps) {
  const [localUser, setLocalUser] = useState<AuthUser | null>(initialUser);
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const fallbackRefresh = useCallback(async (): Promise<AuthUser | null> => {
    setLocalLoading(true);
    setLocalError(null);
    try {
      const me = await apiJson<AuthUser>("/api/v1/auth/me");
      setLocalUser(me);
      return me;
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to refresh session.");
      return null;
    } finally {
      setLocalLoading(false);
    }
  }, []);

  const resolvedValue = useMemo<AuthUserContextValue>(() => {
    if (value) {
      return {
        ...value,
        isProvided: true,
      };
    }
    return {
      user: localUser,
      loading: localLoading,
      error: localError,
      isProvided: true,
      refreshUser: fallbackRefresh,
      setUserData: setLocalUser,
    };
  }, [value, localUser, localLoading, localError, fallbackRefresh]);

  return (
    <AuthUserContext.Provider value={resolvedValue}>{children}</AuthUserContext.Provider>
  );
}

export function useAuthUser(): AuthUserContextValue {
  return useContext(AuthUserContext);
}
