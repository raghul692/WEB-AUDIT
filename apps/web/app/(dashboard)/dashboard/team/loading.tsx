import React from "react";
import { Skeleton, TableRowsSkeleton } from "@/components/ui/skeleton";

export default function TeamLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading team and RBAC">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-5 w-36" />
      </div>
      <div className="rounded-[8px] bg-sheet border border-subtle p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Skeleton className="h-9 w-full rounded-[6px]" />
        <Skeleton className="h-9 w-full rounded-[6px]" />
        <Skeleton className="h-9 w-32 rounded-[6px]" />
      </div>
      <TableRowsSkeleton rows={4} />
    </div>
  );
}
