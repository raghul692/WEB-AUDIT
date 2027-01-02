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

export function ChartPanelSkeleton() {
  return (
    <div className="rounded-[8px] bg-sheet border border-subtle p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24 rounded-[6px]" />
      </div>
      <div className="h-48 rounded-[6px] bg-code border border-subtle p-4 flex flex-col justify-between">
        <Skeleton className="h-px w-full" />
        <Skeleton className="h-px w-full" />
        <Skeleton className="h-px w-full" />
        <Skeleton className="h-px w-full" />
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  );
}

export interface RailListSkeletonProps {
  readonly rows?: number;
}

export function RailListSkeleton({ rows = 4 }: RailListSkeletonProps) {
  return (
    <div className="rounded-[8px] bg-sheet border border-subtle p-4 space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-subtle">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-14" />
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-3 py-1">
            <div className="space-y-1.5 flex-1 min-w-0">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-2.5 w-1/2" />
            </div>
            <Skeleton className="h-4 w-14 shrink-0" />
          </div>
        ))}
      </div>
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

export function DirectorySkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading directory">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-20 rounded-[6px]" />
          <Skeleton className="h-9 w-32 rounded-[6px]" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
        <TelemetryCardSkeleton />
      </div>
      <TableRowsSkeleton rows={6} />
    </div>
  );
}

export function WorkbenchSplitSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading workbench">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28 rounded-[6px]" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4">
          <RailListSkeleton rows={5} />
        </div>
        <div className="lg:col-span-8">
          <ChartPanelSkeleton />
        </div>
      </div>
    </div>
  );
}

export function DossierSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dossier">
      <div className="rounded-[8px] bg-sheet border border-subtle p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-24" />
        </div>
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <TableRowsSkeleton rows={5} />
    </div>
  );
}

export function AuthCardSkeleton({ embedded = false }: { readonly embedded?: boolean }) {
  const card = (
    <div
      aria-busy="true"
      aria-label="Loading authentication stage"
      className={
        embedded
          ? "w-full space-y-5"
          : "glass-instrument w-full max-w-[440px] rounded-outer p-6 sm:p-8 space-y-5"
      }
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-full" />
      </div>
      <Skeleton className="h-10 w-full rounded-[6px]" />
      <div className="space-y-3">
        <Skeleton className="h-9 w-full rounded-[6px]" />
        <Skeleton className="h-9 w-full rounded-[6px]" />
        <Skeleton className="h-10 w-full rounded-[6px]" />
      </div>
    </div>
  );

  if (embedded) return card;

  return (
    <div
      aria-busy="true"
      aria-label="Loading authentication stage"
      className="min-h-[100dvh] bg-canvas hero-blueprint-grid flex items-center justify-center px-4 py-12"
    >
      {card}
    </div>
  );
}
