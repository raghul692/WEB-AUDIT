"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe, Lock, Search, ShieldCheck } from "lucide-react";

export interface TargetComboboxItem {
  readonly id: string;
  readonly project_id: string;
  readonly domain: string;
  readonly url: string;
  readonly verified: boolean;
}

export interface TargetComboboxProps {
  readonly id?: string;
  readonly label?: string;
  readonly targets: readonly TargetComboboxItem[];
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
  readonly loading?: boolean;
}

export function TargetCombobox({
  id,
  label = "Saved target",
  targets,
  selectedId,
  onSelect,
  loading = false,
}: TargetComboboxProps) {
  const generatedId = useId();
  const triggerId = id || generatedId;
  const listboxId = `${triggerId}-listbox`;
  const searchInputId = `${triggerId}-search`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => targets.find((t) => t.id === selectedId) || targets[0] || null,
    [targets, selectedId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return targets;
    return targets.filter(
      (t) => t.domain.toLowerCase().includes(q) || t.url.toLowerCase().includes(q)
    );
  }, [targets, query]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => searchRef.current?.focus());
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [open]);

  function handleToggle() {
    if (targets.length === 0) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setQuery("");
        const idx = targets.findIndex((t) => t.id === selected?.id);
        setActiveIndex(idx >= 0 ? idx : 0);
      }
      return next;
    });
  }

  function commitSelection(target: TargetComboboxItem) {
    onSelect(target.id);
    setOpen(false);
    setQuery("");
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleToggle();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
      );
      return;
    }
    if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      commitSelection(filtered[activeIndex]);
    }
  }

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0" onKeyDown={handleKeyDown}>
      {label && (
        <label htmlFor={triggerId} className="sr-only">
          {label}
        </label>
      )}
      <button
        id={triggerId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        disabled={targets.length === 0}
        onClick={handleToggle}
        className="w-full h-10 min-h-[44px] sm:min-h-[40px] px-3 rounded-control bg-code border border-strong hover:border-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus flex items-center justify-between gap-2.5 text-left transition-colors duration-quick disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Globe className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
          {selected ? (
            <span className="font-mono text-[13px] text-ink-primary truncate">
              {selected.domain}
            </span>
          ) : (
            <span className="text-[13px] text-ink-placeholder">
              {loading ? "Loading saved targets…" : "No saved targets yet"}
            </span>
          )}
        </span>

        <span className="flex items-center gap-2 shrink-0">
          {selected && (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-tag text-[11px] font-medium ${
                selected.verified
                  ? "bg-status-verified-bg text-status-verified-fg border border-status-verified-border"
                  : "bg-elevated text-ink-secondary border border-subtle"
              }`}
            >
              {selected.verified ? (
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Lock className="w-3 h-3" aria-hidden="true" />
              )}
              <span className="hidden min-[400px]:inline">
                {selected.verified ? "Verified owner" : "Public scan"}
              </span>
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-ink-muted transition-transform duration-quick ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-inner bg-elevated border border-strong shadow-grounded overflow-hidden">
          <div className="p-2 border-b border-subtle flex items-center gap-2 bg-rail">
            <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            <label htmlFor={searchInputId} className="sr-only">
              Filter saved targets
            </label>
            <input
              ref={searchRef}
              id={searchInputId}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Filter saved domains…"
              className="w-full bg-transparent text-[13px] text-ink-primary placeholder:text-ink-placeholder focus:outline-none"
            />
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label="Saved targets"
            className="max-h-60 overflow-y-auto divide-y divide-subtle/60 py-1"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-3 text-xs text-ink-muted">No matching saved targets.</li>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = item.id === selected?.id;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={item.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => commitSelection(item)}
                    className={`px-3 py-2.5 min-h-[44px] sm:min-h-[38px] cursor-pointer flex items-center justify-between gap-3 transition-colors duration-quick ${
                      isActive ? "bg-interactive" : "hover:bg-interactive/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[12.5px] text-ink-primary truncate">
                        {item.domain}
                      </div>
                      <div className="font-mono text-[11px] text-ink-muted truncate">{item.url}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-1.5 py-0.5 rounded-tag text-[10.5px] font-medium ${
                          item.verified
                            ? "bg-status-verified-bg text-status-verified-fg"
                            : "bg-code text-ink-muted"
                        }`}
                      >
                        {item.verified ? "Verified owner" : "Public scan"}
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
