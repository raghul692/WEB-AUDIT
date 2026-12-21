import type { ContextTabItem } from "@/components/shells/context-subnav";

export function buildProjectSubnav(
  projectId: string,
  counts?: { targets?: number; scans?: number; findings?: number }
): ContextTabItem[] {
  return [
    { href: `/dashboard/projects/${projectId}`, label: "Summary", exact: true },
    { href: `/dashboard/projects/${projectId}/targets`, label: "Targets", badge: counts?.targets },
    { href: `/dashboard/projects/${projectId}/scans`, label: "Scans", badge: counts?.scans },
    { href: `/dashboard/projects/${projectId}/findings`, label: "Findings", badge: counts?.findings },
    { href: `/dashboard/projects/${projectId}/integrations`, label: "Integrations" },
    { href: `/dashboard/projects/${projectId}/scope`, label: "Scope rules" },
    { href: `/dashboard/projects/${projectId}/settings`, label: "Settings" },
  ];
}

export function buildScanSubnav(
  scanId: string,
  counts?: { engines?: number; assets?: number; findings?: number }
): ContextTabItem[] {
  return [
    { href: `/dashboard/scan/${scanId}`, label: "Overview", exact: true },
    { href: `/dashboard/scan/${scanId}/coverage`, label: "Coverage" },
    {
      href: `/dashboard/scan/${scanId}/engines`,
      label: "Engines",
      badge: counts?.engines,
    },
    { href: `/dashboard/scan/${scanId}/assets`, label: "Assets", badge: counts?.assets },
    {
      href: `/dashboard/scan/${scanId}/findings`,
      label: "Findings",
      badge: counts?.findings,
    },
    { href: `/dashboard/scan/${scanId}/evidence`, label: "Evidence" },
    { href: `/dashboard/scan/${scanId}/report`, label: "Report" },
    { href: `/dashboard/scan/${scanId}/compare`, label: "Compare" },
  ];
}
