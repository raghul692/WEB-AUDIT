import React, { Suspense } from "react";
import type { Metadata } from "next";
import { DashboardOverviewView } from "@/features/dashboard-overview/dashboard-overview-view";
import { OverviewSkeleton } from "@/features/dashboard-overview/components/overview-skeleton";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description: "Security posture index, check coverage telemetry, and active remediation triage.",
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <DashboardOverviewView />
    </Suspense>
  );
}
