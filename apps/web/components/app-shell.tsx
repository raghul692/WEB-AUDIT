"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileText,
  FolderKanban,
  GitBranch,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plug,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  Terminal,
  Users,
  Vault,
  Webhook,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { normalizeList } from "@/lib/api-utils";
import { clearStoredAuth, getStoredWorkspaceId, purgeLegacyStoredToken, setStoredWorkspaceId } from "@/lib/auth";
import { sanitizeReturnTo } from "@/lib/safe-redirect";
import { BrandMark } from "@/components/ui/brand-mark";
import {
  AuthUserProvider,
  useAuthUser,
  type AuthUser,
} from "@/components/auth-user-context";
import {
  ChartPanelSkeleton,
  RailListSkeleton,
  Skeleton,
  TelemetryCardSkeleton,
} from "@/components/ui/skeleton";
import { useDialogFocus } from "@/components/ui/use-dialog-focus";

const CommandPalette = dynamic(
  () => import("@/components/ui/command-palette").then((mod) => mod.CommandPalette),
  { ssr: false }
);

export { AuthUserProvider, useAuthUser, type AuthUser };

type UserMe = AuthUser;

interface WorkspaceOption {
  id: string;
  name: string;
  slug: string;
}

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  readonly exact?: boolean;
}

const CORE_NAV: readonly NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/projects", label: "Projects", icon: FolderKanban },
  { href: "/dashboard/targets", label: "Targets", icon: Globe },
  { href: "/dashboard/scans", label: "Scans", icon: Activity },
  { href: "/dashboard/findings", label: "Findings", icon: AlertTriangle },
  { href: "/dashboard/reports", label: "Reports", icon: FileText },
];

const WORKSPACE_NAV: readonly NavItem[] = [
  { href: "/dashboard/integrations", label: "Integrations", icon: Plug },
  { href: "/dashboard/developer", label: "Developer & API", icon: KeyRound },
  { href: "/dashboard/webhooks", label: "Webhooks", icon: Webhook },
  { href: "/dashboard/team", label: "Team & RBAC", icon: Users },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
  { href: "/dashboard/audit-logs", label: "Audit Logs", icon: ScrollText },
];

const ADVANCED_NAV: readonly NavItem[] = [
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dashboard/schedules", label: "Schedules", icon: CalendarClock },
  { href: "/dashboard/ci-gates", label: "CI/CD Gates", icon: GitBranch },
  { href: "/dashboard/evidence", label: "Evidence Vault", icon: Vault },
  { href: "/dashboard/on-call", label: "On-Call Monitor", icon: ShieldAlert },
  { href: "/dashboard/api-playground", label: "API Playground", icon: Terminal },
];

const PLATFORM_OPS_NAV: readonly NavItem[] = [
  { href: "/dashboard/workers", label: "Workers", icon: Cpu },
];

const ROUTE_LABELS: Readonly<Record<string, string>> = {
  dashboard: "Overview",
  projects: "Projects",
  targets: "Targets",
  scans: "Scans",
  scan: "Scans",
  "scan-setup": "Scan Setup",
  findings: "Findings",
  reports: "Reports",
  integrations: "Integrations",
  developer: "Developer & API",
  webhooks: "Webhooks",
  team: "Team & RBAC",
  settings: "Settings",
  "audit-logs": "Audit Logs",
  account: "Account",
  analytics: "Analytics",
  schedules: "Schedules",
  "ci-gates": "CI/CD Gates",
  evidence: "Evidence Vault",
  "on-call": "On-Call Monitor",
  "api-playground": "API Playground",
  workers: "Workers",
  engines: "Coverage & Engines",
  assets: "Assets",
  report: "Report",
  compare: "Compare",
  scope: "Scope Rules",
};

interface BreadcrumbItem {
  readonly label: string;
  readonly href: string | null;
}

function formatSegment(segment: string): string {
  const known = ROUTE_LABELS[segment];
  if (known) return known;
  if (segment.length > 18) return `${segment.slice(0, 8)}…`;
  return segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length <= 1) return [{ label: "Overview", href: null }];

  const segments = parts.slice(1);
  return segments.map((segment, index) => {
    const isLast = index === segments.length - 1;
    if (isLast) {
      return { label: formatSegment(segment), href: null };
    }
    if (segment === "scan" && index === 0) {
      return { label: "Scans", href: "/dashboard/scans" };
    }
    if (segments[0] === "scan" && index === 1) {
      return { label: formatSegment(segment), href: `/dashboard/scan/${segment}` };
    }
    const href = `/dashboard/${segments.slice(0, index + 1).join("/")}`;
    return { label: formatSegment(segment), href };
  });
}

function isRouteActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  if (item.href === "/dashboard/scans" && pathname.startsWith("/dashboard/scan/")) return true;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function getInitials(email?: string): string {
  if (!email) return "WA";
  const local = email.split("@")[0] || "wa";
  return local.slice(0, 2).toUpperCase();
}

export interface AppShellProps {
  readonly children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const advancedPanelId = useId();

  const [user, setUser] = useState<UserMe | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const visibleAdvancedNav = useMemo(
    () =>
      user?.is_platform_admin
        ? [...ADVANCED_NAV, ...PLATFORM_OPS_NAV]
        : ADVANCED_NAV,
    [user?.is_platform_admin]
  );

  const inAdvancedRoute = useMemo(
    () => visibleAdvancedNav.some((item) => isRouteActive(pathname, item)),
    [pathname, visibleAdvancedNav]
  );
  const [advancedOpen, setAdvancedOpen] = useState(inAdvancedRoute);

  useEffect(() => {
    if (inAdvancedRoute) setAdvancedOpen(true);
  }, [inAdvancedRoute]);

  useDialogFocus(mobileDrawerRef, {
    open: mobileOpen,
    onClose: () => setMobileOpen(false),
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeRef = useRef(true);

  const refreshUser = useCallback(async (): Promise<UserMe | null> => {
    try {
      const res = await apiRequest("/api/v1/auth/me");
      if (!activeRef.current) return null;
      if (!res.ok) {
        setApiHealthy(res.status < 500);
        if (res.status === 401) {
          const currentPath =
            typeof window !== "undefined" ? window.location.pathname : "/dashboard";
          const safeNext = sanitizeReturnTo(currentPath, "/dashboard");
          routerRef.current.replace(`/login?returnTo=${encodeURIComponent(safeNext)}`);
        } else {
          setAuthError("Session check unavailable");
        }
        return null;
      }
      const me = (await res.json()) as UserMe;
      if (!activeRef.current) return null;
      setApiHealthy(true);
      setUser(me);
      setAuthError(null);
      if (!getStoredWorkspaceId()) {
        setStoredWorkspaceId(me.workspace_id);
      }

      const wsRes = await apiRequest("/api/v1/workspaces", { skipAuthRedirect: true });
      if (wsRes.ok && activeRef.current) {
        const wsBody: unknown = await wsRes.json();
        setWorkspaces(normalizeList<WorkspaceOption>(wsBody));
      } else if (activeRef.current) {
        setAuthError("Could not refresh workspace list");
      }
      return me;
    } catch {
      if (activeRef.current) {
        setApiHealthy(false);
        setAuthError("Unable to reach API");
      }
      return null;
    } finally {
      if (activeRef.current) setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    activeRef.current = true;
    purgeLegacyStoredToken();
    void refreshUser();

    return () => {
      activeRef.current = false;
    };
  }, [refreshUser]);

  const authContextValue = useMemo(
    () => ({
      user,
      loading: authLoading,
      error: authError,
      refreshUser,
      setUserData: setUser,
    }),
    [user, authLoading, authError, refreshUser]
  );

  function handleWorkspaceSwitch(wsId: string) {
    setStoredWorkspaceId(wsId);
    window.location.reload();
  }

  async function handleLogout() {
    try {
      await apiRequest("/api/v1/auth/logout", { method: "POST", skipAuthRedirect: true });
    } catch {
      // Proceed with local session clearing so user is never stuck signed in client-side.
    } finally {
      clearStoredAuth();
      router.push("/login");
    }
  }

  const crumbs = buildBreadcrumbs(pathname);

  function renderNavList(items: readonly NavItem[]) {
    return items.map((item) => {
      const Icon = item.icon;
      const active = isRouteActive(pathname, item);
      return (
        <Link
          key={item.href}
          href={item.href}
          aria-current={active ? "page" : undefined}
          onClick={() => setMobileOpen(false)}
          className={`min-h-[44px] lg:min-h-[32px] px-2.5 rounded-[6px] border-l-2 flex items-center gap-2.5 text-[13px] transition-colors duration-quick ${
            active
              ? "bg-elevated border-action text-ink-primary font-semibold"
              : "border-transparent text-ink-secondary hover:bg-elevated/70 hover:text-ink-primary"
          }`}
        >
          <Icon className="w-4 h-4 shrink-0" strokeWidth={1.65} aria-hidden="true" />
          <span className="truncate">{item.label}</span>
        </Link>
      );
    });
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-rail border-r border-subtle w-[248px] shrink-0 px-3 py-3.5 justify-between">
      <div className="min-h-0 flex flex-col flex-1">
        {/* Workspace Brand & Switcher */}
        <div className="pb-3 mb-2 border-b border-subtle flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Link
              href="/dashboard"
              className="shrink-0 rounded-[5px]"
              aria-label="Website Audit Overview"
            >
              <BrandMark size={24} />
            </Link>
            <div className="relative min-w-0 flex-1">
              <label htmlFor="ws-switcher" className="sr-only">
                Active Workspace
              </label>
              <select
                id="ws-switcher"
                value={user?.workspace_id || ""}
                onChange={(e) => handleWorkspaceSwitch(e.target.value)}
                disabled={authLoading && workspaces.length === 0}
                className="w-full h-8 min-h-[44px] lg:min-h-[32px] appearance-none bg-transparent pr-5 text-[13.5px] font-semibold text-ink-primary rounded-[5px] truncate cursor-pointer disabled:opacity-60"
              >
                {workspaces.length > 0 ? (
                  workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))
                ) : (
                  <option value={user?.workspace_id || ""}>
                    {user ? user.workspace_name : "Workspace"}
                  </option>
                )}
              </select>
              <ChevronDown
                className="w-3.5 h-3.5 text-ink-muted pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden h-11 w-11 inline-flex items-center justify-center rounded-[6px] text-ink-secondary hover:text-ink-primary hover:bg-interactive"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav
          className="sidebar-scroll flex-1 overflow-y-auto space-y-3.5 pr-1 py-1"
          aria-label="Workspace navigation"
        >
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-[0.05em] uppercase text-ink-muted">
              Core
            </div>
            {renderNavList(CORE_NAV)}
          </div>

          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-[0.05em] uppercase text-ink-muted">
              Workspace
            </div>
            {renderNavList(WORKSPACE_NAV)}
          </div>

          <div className="space-y-0.5">
            <button
              type="button"
              aria-expanded={advancedOpen}
              aria-controls={advancedPanelId}
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="w-full min-h-[44px] lg:min-h-[28px] px-2.5 rounded-[6px] flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted hover:text-ink-primary hover:bg-elevated/70 transition-colors duration-quick"
            >
              <span>Advanced</span>
              {advancedOpen ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            {advancedOpen && (
              <div id={advancedPanelId} className="space-y-0.5 pt-0.5">
                {renderNavList(visibleAdvancedNav)}
              </div>
            )}
          </div>
        </nav>
      </div>

      {/* Bottom Principal Row */}
      <div className="pt-2.5 mt-2 border-t border-subtle space-y-1.5">
        {authError && !authLoading && (
          <div
            role="status"
            className="px-2.5 py-1.5 rounded-[5px] bg-status-medium-bg border border-status-medium-border text-[11.5px] text-status-medium-fg"
          >
            {authError}
          </div>
        )}

        {authLoading ? (
          <div
            className="flex items-center gap-2.5 px-2 py-2"
            aria-label="Loading account details"
          >
            <Skeleton className="w-7 h-7 rounded-full shrink-0" />
            <div className="flex-1 space-y-1.5 min-w-0">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-2.5 w-14" />
            </div>
          </div>
        ) : user ? (
          <div className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-[6px] hover:bg-elevated transition-colors duration-quick">
            <Link
              href="/dashboard/account"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 min-w-0 flex-1 min-h-[44px] lg:min-h-[36px]"
            >
              <span className="w-7 h-7 rounded-full bg-interactive border border-strong inline-flex items-center justify-center text-[11px] font-semibold text-ink-primary shrink-0">
                {getInitials(user.email)}
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-ink-primary truncate">
                  {user.email}
                </div>
                <div className="text-[11px] text-ink-muted capitalize">{user.role}</div>
              </div>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="h-8 w-8 min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] inline-flex items-center justify-center rounded-[6px] text-ink-muted hover:text-ink-primary hover:bg-interactive shrink-0 transition-colors duration-quick"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.65} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="flex items-center justify-center h-9 min-h-[44px] lg:min-h-[36px] rounded-[6px] bg-action text-action-ink text-[13.5px] font-semibold hover:bg-action-hover transition-colors duration-quick"
          >
            Sign in
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink-primary flex">
      {/* Desktop Sticky Sidebar */}
      <aside aria-label="Workspace sidebar" className="hidden lg:block sticky top-0 h-[100dvh] shrink-0 z-40">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
          <div
            className="fixed inset-0 bg-canvas/85"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div ref={mobileDrawerRef} tabIndex={-1} className="relative z-10 h-full focus:outline-none">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-canvas">
        <header className="sticky top-0 z-30 h-[52px] border-b border-subtle bg-canvas px-4 sm:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden h-11 w-11 rounded-[6px] border border-strong bg-transparent text-ink-primary inline-flex items-center justify-center shrink-0 hover:bg-interactive"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-[13.5px] text-ink-muted min-w-0 overflow-hidden"
            >
              <Link
                href="/dashboard"
                className="hidden sm:inline-flex items-center min-h-[28px] px-1 rounded-[4px] hover:text-ink-primary truncate transition-colors duration-quick"
              >
                {user?.workspace_name || "Workspace"}
              </Link>
              <span className="hidden sm:inline text-ink-muted" aria-hidden="true">
                /
              </span>
              {crumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb.label}-${idx}`}>
                  {idx > 0 && (
                    <ChevronRight className="hidden sm:inline-block w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                  )}
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      className="hidden sm:inline-flex items-center min-h-[28px] px-1 rounded-[4px] hover:text-ink-primary truncate transition-colors duration-quick"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      aria-current="page"
                      className="text-ink-primary font-semibold truncate px-1"
                    >
                      {crumb.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Search workspace"
              className="sm:hidden h-11 w-11 inline-flex items-center justify-center rounded-[6px] border border-strong bg-sheet text-ink-secondary hover:text-ink-primary"
            >
              <Search className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              title="Search workspace (Ctrl+K / Cmd+K)"
              className="hidden sm:inline-flex items-center justify-between gap-3 h-9 min-h-[36px] w-[190px] px-3 rounded-[6px] bg-sheet border border-subtle hover:border-strong text-[13px] text-ink-placeholder hover:text-ink-secondary transition-colors duration-quick"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">Search…</span>
              </span>
              <kbd
                aria-hidden="true"
                className="font-mono text-[11px] text-ink-secondary bg-elevated border border-subtle rounded-[4px] px-1.5 py-0.5 shrink-0"
              >
                ⌘K
              </kbd>
            </button>

            <div
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-[6px] bg-sheet border border-subtle text-[12px]"
              title="Backend API status"
              role="status"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  apiHealthy === true
                    ? "bg-status-verified-fg"
                    : apiHealthy === false
                    ? "bg-status-critical-fg"
                    : "bg-ink-muted"
                }`}
                aria-hidden="true"
              />
              <span className="hidden md:inline text-ink-secondary font-medium whitespace-nowrap">
                {apiHealthy === true
                  ? "API Online"
                  : apiHealthy === false
                  ? "API Offline"
                  : "Checking"}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 py-5 sm:px-7 sm:py-6 pb-12">
          {authLoading || !user ? (
            <div className="space-y-6" aria-busy="true" aria-label="Verifying session">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-2">
                  <Skeleton className="h-7 w-40" />
                  <Skeleton className="h-4 w-72 max-w-full" />
                </div>
                <Skeleton className="h-9 w-28 rounded-[6px]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <TelemetryCardSkeleton />
                <TelemetryCardSkeleton />
                <TelemetryCardSkeleton />
                <TelemetryCardSkeleton />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8">
                  <ChartPanelSkeleton />
                </div>
                <div className="lg:col-span-4">
                  <RailListSkeleton rows={4} />
                </div>
              </div>
            </div>
          ) : (
            <AuthUserProvider value={authContextValue}>{children}</AuthUserProvider>
          )}
        </main>
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        isPlatformAdmin={Boolean(user?.is_platform_admin)}
      />
    </div>
  );
}
