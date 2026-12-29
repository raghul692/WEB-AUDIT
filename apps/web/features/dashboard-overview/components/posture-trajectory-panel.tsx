"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { BarChart3, ChevronLeft, ChevronRight, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TrajectoryPoint, TrajectorySeries } from "../types";

export interface PostureTrajectoryPanelProps {
  readonly series: TrajectorySeries;
}

const CHART_W = 660;
const CHART_H = 196;
const LEFT = 40;
const RIGHT = 620;
const BOTTOM = 162;
const Y_TICKS = [0, 25, 50, 75, 100] as const;

function pickAxisLabels(points: readonly TrajectoryPoint[]): TrajectoryPoint[] {
  if (points.length <= 1) return [...points];
  if (points.length === 2) return [points[0], points[1]];
  const mid = points[Math.floor((points.length - 1) / 2)];
  return [points[0], mid, points[points.length - 1]];
}

function getTickY(tick: number): number {
  return 162 - (tick / 100) * (162 - 18);
}

function buildAreaPath(points: readonly TrajectoryPoint[]): string {
  if (points.length < 2) return "";
  const first = points[0];
  const last = points[points.length - 1];
  const line = points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.yPosture.toFixed(1)}`)
    .join(" ");
  return `${line} L${last.x.toFixed(1)},${BOTTOM} L${first.x.toFixed(1)},${BOTTOM} Z`;
}

export function PostureTrajectoryPanel({ series }: PostureTrajectoryPanelProps) {
  const areaGradientId = useId();
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
  const [showCoverage, setShowCoverage] = useState(true);
  const [activePointId, setActivePointId] = useState<string | null>(null);

  const points = series.points;
  const activeIndex = Math.max(
    0,
    activePointId ? points.findIndex((p) => p.id === activePointId) : points.length - 1
  );
  const activePoint = points[activeIndex] ?? null;
  const axisLabels = pickAxisLabels(points);
  const areaPath = buildAreaPath(points);

  function stepPoint(delta: -1 | 1) {
    if (points.length === 0) return;
    const nextIdx = Math.max(0, Math.min(points.length - 1, activeIndex + delta));
    setActivePointId(points[nextIdx].id);
  }

  return (
    <section
      aria-labelledby="trajectory-heading"
      className="rounded-inner bg-sheet border border-subtle p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="trajectory-heading"
              className="font-display text-base font-semibold text-ink-primary"
            >
              Posture &amp; Coverage Trajectory
            </h2>
            <span className="font-mono text-[11px] text-ink-muted px-1.5 py-0.5 rounded-tag bg-code border border-subtle">
              v{series.formulaVersion}
            </span>
          </div>
          <p className="text-xs text-ink-secondary">
            Compatible scored runs plotted chronologically · hover markers or step runs to inspect values
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {series.hasCoverageSeries && viewMode === "chart" && (
            <button
              type="button"
              aria-pressed={showCoverage}
              onClick={() => setShowCoverage((prev) => !prev)}
              className={`min-h-[44px] sm:min-h-[32px] px-2.5 rounded-control border text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-quick ${
                showCoverage
                  ? "bg-status-verified-bg border-status-verified-border text-status-verified-fg"
                  : "bg-code border-subtle text-ink-muted hover:text-ink-primary"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-current" aria-hidden="true" />
              <span>Coverage %</span>
            </button>
          )}

          {points.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setViewMode((m) => (m === "chart" ? "table" : "chart"))}
            >
              {viewMode === "chart" ? (
                <>
                  <Table2 className="w-3.5 h-3.5" strokeWidth={1.65} aria-hidden="true" />
                  <span>View data</span>
                </>
              ) : (
                <>
                  <BarChart3 className="w-3.5 h-3.5" strokeWidth={1.65} aria-hidden="true" />
                  <span>Show chart</span>
                </>
              )}
            </Button>
          )}

          <Link
            href="/dashboard/analytics"
            className="min-h-[44px] sm:min-h-[32px] px-2 inline-flex items-center text-xs font-medium text-accent hover:underline"
          >
            Deep analytics →
          </Link>
        </div>
      </div>

      {points.length === 0 ? (
        <div className="rounded-control bg-code border border-subtle px-5 py-10 text-center space-y-2">
          <p className="text-sm font-medium text-ink-primary">No scored runs in this window</p>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Launch a bounded public audit or widen your time window to plot Posture Index and Check Coverage history.
          </p>
        </div>
      ) : viewMode === "table" ? (
        <div className="overflow-x-auto rounded-control border border-subtle bg-code">
          <table
            aria-label="Posture and coverage history"
            className="w-full text-xs tabular-nums"
          >
            <thead>
              <tr className="border-b border-subtle text-ink-muted">
                <th className="py-2 px-3 text-left font-medium">Run Date</th>
                <th className="py-2 px-3 text-left font-medium">Target</th>
                <th className="py-2 px-3 text-left font-medium">Mode</th>
                <th className="py-2 px-3 text-right font-medium">Posture</th>
                <th className="py-2 px-3 text-right font-medium">Coverage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {points.map((pt) => (
                <tr key={pt.id} className="hover:bg-elevated transition-colors duration-quick">
                  <td className="py-2 px-3 text-ink-secondary">{pt.dateUtc}</td>
                  <td className="py-2 px-3 font-mono text-ink-primary">{pt.targetDomain}</td>
                  <td className="py-2 px-3 capitalize text-ink-secondary">{pt.mode}</td>
                  <td className="py-2 px-3 text-right font-mono font-medium text-accent">
                    {pt.posture.toFixed(1)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-status-verified-fg">
                    {pt.coverage !== null ? `${pt.coverage.toFixed(0)}%` : "N/A"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Interactive Readout + Accessible Run Stepper */}
          {activePoint && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-control bg-code border border-subtle text-xs tabular-nums">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                {points.length > 1 && (
                  <div className="inline-flex items-center gap-1" role="group" aria-label="Step trajectory runs">
                    <button
                      type="button"
                      onClick={() => stepPoint(-1)}
                      disabled={activeIndex <= 0}
                      aria-label="Inspect previous run"
                      className="h-7 w-7 min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-tag border border-subtle bg-elevated text-ink-secondary hover:text-ink-primary disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepPoint(1)}
                      disabled={activeIndex >= points.length - 1}
                      aria-label="Inspect next run"
                      className="h-7 w-7 min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-tag border border-subtle bg-elevated text-ink-secondary hover:text-ink-primary disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                )}
                <span className="font-mono text-ink-primary font-medium truncate">
                  {activePoint.targetDomain}
                </span>
                <span className="text-ink-muted">{activePoint.dateUtc}</span>
                <span className="capitalize text-ink-secondary">{activePoint.mode} mode</span>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <span className="text-ink-secondary">
                  Posture:{" "}
                  <strong className="font-mono text-accent">{activePoint.posture.toFixed(1)}</strong>
                </span>
                <span className="text-ink-secondary">
                  Coverage:{" "}
                  <strong className="font-mono text-status-verified-fg">
                    {activePoint.coverage !== null ? `${activePoint.coverage.toFixed(0)}%` : "N/A"}
                  </strong>
                </span>
                <Link
                  href={`/dashboard/scan/${activePoint.id}`}
                  className="text-accent hover:underline font-medium"
                >
                  Open run →
                </Link>
              </div>
            </div>
          )}

          {/* SVG Trajectory Stage */}
          <figure className="rounded-control bg-code border border-subtle p-3">
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              aria-hidden="true"
              className="w-full h-48 sm:h-56 select-none"
            >
              <defs>
                <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E2944B" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#E2944B" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {Y_TICKS.map((tick) => {
                const y = getTickY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={LEFT}
                      y1={y}
                      x2={RIGHT}
                      y2={y}
                      className="stroke-subtle"
                      strokeDasharray={tick === 0 ? undefined : "3 3"}
                      strokeWidth="1"
                    />
                    <text
                      x={LEFT - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-ink-muted font-mono text-[10.5px] tabular-nums"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {areaPath && <path d={areaPath} fill={`url(#${areaGradientId})`} />}

              {activePoint && (
                <line
                  x1={activePoint.x}
                  y1={14}
                  x2={activePoint.x}
                  y2={BOTTOM}
                  className="stroke-strong"
                  strokeDasharray="2 2"
                  strokeWidth="1"
                />
              )}

              {showCoverage && series.hasCoverageSeries && (
                <polyline
                  points={series.coveragePolyline}
                  fill="none"
                  className="stroke-status-verified-fg"
                  strokeWidth="1.75"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {points.length > 1 && (
                <polyline
                  points={series.posturePolyline}
                  fill="none"
                  className="stroke-action"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {points.map((pt) => {
                const isSelected = activePoint?.id === pt.id;
                return (
                  <g key={pt.id}>
                    {showCoverage && pt.yCoverage !== null && (
                      <circle
                        cx={pt.x}
                        cy={pt.yCoverage}
                        r={isSelected ? 4 : 3}
                        className="fill-status-verified-fg"
                      />
                    )}
                    <circle
                      cx={pt.x}
                      cy={pt.yPosture}
                      r={isSelected ? 5.5 : 4}
                      onMouseEnter={() => setActivePointId(pt.id)}
                      onClick={() => setActivePointId(pt.id)}
                      className={`cursor-pointer ${
                        isSelected ? "fill-action stroke-ink-primary" : "fill-action stroke-code"
                      }`}
                      strokeWidth="1.75"
                    />
                  </g>
                );
              })}

              {axisLabels.map((pt) => (
                <text
                  key={`x-${pt.id}`}
                  x={pt.x}
                  y={184}
                  textAnchor="middle"
                  className="fill-ink-muted font-mono text-[10.5px] tabular-nums"
                >
                  {pt.dateShort}
                </text>
              ))}
            </svg>
            <figcaption className="sr-only">
              Security Posture Index trajectory across {points.length} compatible scan runs.
              {activePoint
                ? ` Selected run: ${activePoint.targetDomain} on ${activePoint.dateUtc}, Posture ${activePoint.posture.toFixed(1)} out of 100.`
                : ""}
            </figcaption>

            {points.length === 1 && (
              <p className="text-[11.5px] text-ink-muted text-center pt-1">
                Single scored run plotted. Complete at least 2 compatible runs to connect trend line.
              </p>
            )}
          </figure>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-muted">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-action inline-block" aria-hidden="true" />
                <span>Posture Index (0–100)</span>
              </span>
              {series.hasCoverageSeries && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3 h-0.5 border-t border-dashed border-status-verified-fg inline-block"
                    aria-hidden="true"
                  />
                  <span>Check Coverage %</span>
                </span>
              )}
            </div>
            <span className="tabular-nums">{points.length} compatible runs shown</span>
          </div>
        </div>
      )}
    </section>
  );
}
