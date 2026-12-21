"use client";

import React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, X } from "lucide-react";

export interface AppliedFilterChip {
  readonly key: string;
  readonly label: string;
  readonly onRemove: () => void;
}

export interface AppliedFilterChipsProps {
  readonly chips: readonly AppliedFilterChip[];
  readonly onClearAll?: () => void;
}

export function AppliedFilterChips({ chips, onClearAll }: AppliedFilterChipsProps) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Applied filters">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={chip.onRemove}
          className="inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-0.5 rounded-tag bg-elevated border border-subtle text-xs text-ink-secondary hover:text-ink-primary hover:border-strong transition-colors duration-quick"
          aria-label={`Remove filter: ${chip.label}`}
        >
          <span>{chip.label}</span>
          <X className="w-3 h-3 text-ink-muted" aria-hidden="true" />
        </button>
      ))}
      {onClearAll && chips.length > 1 && (
        <button
          type="button"
          onClick={onClearAll}
          className="text-xs text-accent hover:text-ink-primary px-2 min-h-[28px] underline-offset-2 hover:underline"
        >
          Clear all
        </button>
      )}
    </div>
  );
}

export type SortDirection = "asc" | "desc";

export interface SortableHeaderProps {
  readonly label: string;
  readonly active: boolean;
  readonly direction: SortDirection;
  readonly onSort: () => void;
  readonly className?: string;
}

export function SortableHeader({
  label,
  active,
  direction,
  onSort,
  className = "",
}: SortableHeaderProps) {
  const Icon = active ? (direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
      className={`text-left ${className}`}
    >
      <button
        type="button"
        onClick={onSort}
        className="inline-flex items-center gap-1 min-h-[28px] text-xs font-semibold text-ink-muted hover:text-ink-primary transition-colors duration-quick uppercase tracking-wider"
      >
        <span>{label}</span>
        <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      </button>
    </th>
  );
}

export interface TablePaginationProps {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly onPageChange: (nextPage: number) => void;
}

export function TablePagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
}: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-subtle text-xs text-ink-muted">
      <span className="tabular-nums">
        Showing {start}–{end} of {totalItems}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="min-h-[32px] touch-target-mobile px-3 rounded-control border border-subtle text-ink-secondary hover:text-ink-primary hover:bg-interactive disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-quick"
        >
          Previous
        </button>
        <span className="px-2 tabular-nums text-ink-secondary">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="min-h-[32px] touch-target-mobile px-3 rounded-control border border-subtle text-ink-secondary hover:text-ink-primary hover:bg-interactive disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-quick"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export type DistinctEmptyKind = "no_data" | "no_filter_match" | "no_findings_check_coverage";

export interface TableEmptyNoticeProps {
  readonly kind: DistinctEmptyKind;
  readonly entityLabel: string;
  readonly onResetFilters?: () => void;
  readonly coverageHref?: string;
}

export function TableEmptyNotice({
  kind,
  entityLabel,
  onResetFilters,
  coverageHref,
}: TableEmptyNoticeProps) {
  if (kind === "no_filter_match") {
    return (
      <div className="px-6 py-10 text-center space-y-2.5">
        <p className="text-sm font-semibold text-ink-primary">No matching {entityLabel}</p>
        <p className="text-xs text-ink-muted max-w-md mx-auto">
          Your current search or filter combination excluded every record. Remove one or more filters to view results.
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-control border border-strong text-xs font-medium text-accent hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
          >
            Reset filters
          </button>
        )}
      </div>
    );
  }

  if (kind === "no_findings_check_coverage") {
    return (
      <div className="px-6 py-10 text-center space-y-2.5">
        <p className="text-sm font-semibold text-ink-primary">No findings recorded — check coverage</p>
        <p className="text-xs text-ink-muted max-w-md mx-auto">
          Zero findings never guarantees zero vulnerabilities. Inspect engine coverage to confirm which checks completed, skipped, or were not tested.
        </p>
        {coverageHref && (
          <a
            href={coverageHref}
            className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-control border border-strong text-xs font-medium text-accent hover:text-ink-primary hover:bg-interactive transition-colors duration-quick"
          >
            Inspect coverage breakdown
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="px-6 py-10 text-center space-y-1.5">
      <p className="text-sm font-semibold text-ink-primary">No {entityLabel} yet</p>
      <p className="text-xs text-ink-muted max-w-md mx-auto">
        Records will appear here once an authorized scan or configuration step creates them.
      </p>
    </div>
  );
}
