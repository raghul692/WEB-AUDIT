import React from "react";
import { cn } from "@/lib/utils";

export interface SkeletonProps {
  readonly className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton-bar rounded-[4px]", className)}
    />
  );
}

export function TelemetryCardSkeleton() {
  return (
    <div className="rounded-[8px] bg-sheet border border-subtle p-4 space-y-2.5">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-6 w-20" />
      <Skeleton className="h-3 w-36" />
    </div>
  );
}

export interface TableRowsSkeletonProps {
  readonly rows?: number;
}

export function TableRowsSkeleton({ rows = 5 }: TableRowsSkeletonProps) {
  return (
    <div className="border border-subtle rounded-[8px] bg-sheet divide-y divide-subtle">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 px-3.5 flex items-center justify-between gap-4">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}
