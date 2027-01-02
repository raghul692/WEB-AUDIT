import React from "react";
import { Skeleton, TableRowsSkeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading settings">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-subtle">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-64 max-w-full rounded-[6px]" />
      </div>

      <div className="flex flex-col md:flex-row gap-6 lg:gap-8 items-start">
        <div className="w-full md:w-[240px] shrink-0 space-y-2">
          <Skeleton className="h-10 w-full rounded-[6px]" />
          <Skeleton className="h-10 w-full rounded-[6px]" />
          <Skeleton className="h-10 w-full rounded-[6px]" />
          <Skeleton className="h-10 w-full rounded-[6px]" />
          <Skeleton className="h-10 w-full rounded-[6px]" />
        </div>
        <div className="flex-1 min-w-0 w-full space-y-5">
          <TableRowsSkeleton rows={5} />
          <TableRowsSkeleton rows={3} />
        </div>
      </div>
    </div>
  );
}
