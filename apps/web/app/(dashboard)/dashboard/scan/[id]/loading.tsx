import React from "react";
import {
  RailListSkeleton,
  Skeleton,
  TableRowsSkeleton,
  TelemetryCardSkeleton,
} from "@/components/ui/skeleton";

export default function ScanDetailLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading scan run">
      <div className="flex flex-wrap items-center gap-2 border-b border-subtle pb-3">
        <Skeleton className="h-8 w-24 rounded-[6px]" />
        <Skeleton className="h-8 w-24 rounded-[6px]" />
        <Skeleton className="h-8 w-24 rounded-[6px]" />
        <Skeleton className="h-8 w-24 rounded-[6px]" />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-5 w-20 rounded-[4px]" />
          </div>
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-9 rounded-[6px]" />
          <Skeleton className="h-9 w-32 rounded-[6px]" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
      </div>

      <div className="rounded-[8px] bg-sheet border border-subtle p-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Skeleton className="h-8 w-full rounded-[6px]" />
          <Skeleton className="h-8 w-full rounded-[6px]" />
          <Skeleton className="h-8 w-full rounded-[6px]" />
          <Skeleton className="h-8 w-full rounded-[6px]" />
          <Skeleton className="h-8 w-full rounded-[6px]" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <TableRowsSkeleton rows={6} />
        </div>
        <div className="lg:col-span-4">
          <RailListSkeleton rows={5} />
        </div>
      </div>
    </div>
  );
}
