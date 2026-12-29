import React, { Suspense } from "react";
import { DashboardOverviewView } from "@/features/dashboard-overview/dashboard-overview-view";
import { OverviewSkeleton } from "@/features/dashboard-overview/components/overview-skeleton";

export default function DashboardPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <DashboardOverviewView />
    </Suspense>
  );
}
