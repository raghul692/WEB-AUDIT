import React from "react";
import {
  ChartPanelSkeleton,
  RailListSkeleton,
  Skeleton,
  TableRowsSkeleton,
  TelemetryCardSkeleton,
} from "@/components/ui/skeleton";

export function OverviewSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading workspace overview"
    >
      {/* Header Controls Skeleton */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-48 rounded-[6px]" />
          <Skeleton className="h-9 w-28 rounded-[6px]" />
          <Skeleton className="h-9 w-24 rounded-[6px]" />
        </div>
      </div>

      {/* KPI Strip Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
      </div>

      {/* Main 8/4 Asymmetric Grid Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <ChartPanelSkeleton />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <RailListSkeleton rows={4} />
            <RailListSkeleton rows={4} />
          </div>
          <TableRowsSkeleton rows={5} />
        </div>

        <div className="lg:col-span-4 space-y-5">
          <RailListSkeleton rows={4} />
          <RailListSkeleton rows={3} />
          <RailListSkeleton rows={3} />
        </div>
      </div>
    </div>
  );
}
