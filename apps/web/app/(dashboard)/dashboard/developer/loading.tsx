import React from "react";
import { Skeleton, TableRowsSkeleton } from "@/components/ui/skeleton";

export default function DeveloperLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading developer API keys">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-32 rounded-[6px]" />
          <Skeleton className="h-9 w-28 rounded-[6px]" />
          <Skeleton className="h-9 w-32 rounded-[6px]" />
        </div>
      </div>
      <TableRowsSkeleton rows={4} />
    </div>
  );
}
