import React from "react";
import {
  ChartPanelSkeleton,
  RailListSkeleton,
  Skeleton,
} from "@/components/ui/skeleton";

export default function DemoLoading() {
  return (
    <div
      className="max-w-[1440px] mx-auto px-4 sm:px-7 py-10 space-y-8"
      aria-busy="true"
      aria-label="Loading interactive audit sandbox"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-subtle">
        <div className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-8 w-80 max-w-full" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-44 rounded-[6px]" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <div
            key={i}
            className="rounded-[6px] bg-rail border border-subtle px-3 py-2.5 space-y-2"
          >
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[42fr_58fr] gap-6 items-start">
        <RailListSkeleton rows={5} />
        <ChartPanelSkeleton />
      </div>
    </div>
  );
}
