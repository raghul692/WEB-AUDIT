"use client";

import React, { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  EXCLUSION_PRESETS,
  parseExclusionList,
  serializeExclusionList,
} from "@/features/scans/scan-profile-manifest";

export interface ExclusionChipsInputProps {
  readonly value: string;
  readonly onChange: (nextCommaList: string) => void;
}

export function ExclusionChipsInput({ value, onChange }: ExclusionChipsInputProps) {
  const inputId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState("");

  const paths = parseExclusionList(value);

  function addPath(candidate: string) {
    const cleaned = candidate.trim();
    if (!cleaned || paths.includes(cleaned)) return;
    onChange(serializeExclusionList([...paths, cleaned]));
  }

  function removePath(target: string) {
    onChange(serializeExclusionList(paths.filter((p) => p !== target)));
  }

  function handleAddClick() {
    if (!draft.trim()) return;
    addPath(draft);
    setDraft("");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    handleAddClick();
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-[13px] font-medium text-ink-secondary">
          Excluded paths
        </label>
        <span className="text-[11px] font-mono text-ink-muted tabular-nums">
          {paths.length} {paths.length === 1 ? "rule" : "rules"} active
        </span>
      </div>

      {paths.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Active path exclusions">
          {paths.map((path) => (
            <li
              key={path}
              className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-tag bg-code border border-subtle font-mono text-xs text-ink-primary"
            >
              <span>{path}</span>
              <button
                type="button"
                onClick={() => removePath(path)}
                aria-label={`Remove ${path}`}
                className="w-6 h-6 min-w-[24px] min-h-[24px] rounded-tag text-ink-muted hover:text-ink-primary hover:bg-interactive inline-flex items-center justify-center transition-colors duration-quick"
              >
                <X className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Add path pattern, e.g. /internal/*"
          aria-describedby={hintId}
          className="min-w-0 flex-1 w-full sm:w-auto h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control bg-code border border-strong text-[13px] font-mono text-ink-primary placeholder:text-ink-placeholder focus:outline-none focus:border-focus"
        />
        <button
          type="button"
          onClick={handleAddClick}
          disabled={!draft.trim()}
          className="h-9 min-h-[44px] sm:min-h-[36px] px-3 rounded-control border border-strong bg-elevated text-xs font-medium text-ink-primary hover:bg-interactive disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors duration-quick"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Add path</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="text-[11.5px] text-ink-muted mr-1">Presets:</span>
        {EXCLUSION_PRESETS.map((preset) => {
          const active = paths.includes(preset);
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => (active ? removePath(preset) : addPath(preset))}
              className={`min-h-[26px] px-2 py-0.5 rounded-tag border font-mono text-[11px] transition-colors duration-quick ${
                active
                  ? "bg-accent-soft border-accent-border text-accent"
                  : "bg-rail border-subtle text-ink-muted hover:text-ink-primary hover:border-strong"
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>

      <p id={hintId} className="text-[12px] text-ink-muted">
        Same-origin exclusions always override crawler discovery.
      </p>
    </div>
  );
}
