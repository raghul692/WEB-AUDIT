"use client";

import React, { useEffect, useState } from "react";
import { Keyboard, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SettingCard } from "../components/setting-card";
import { DEFAULT_SHORTCUTS } from "../types";

export interface AppearanceShortcutsCardProps {
  readonly bindings: Readonly<Record<string, string>>;
  readonly highlighted?: boolean;
  readonly onUpdateBinding: (shortcutId: string, keys: string) => void;
  readonly onResetBindings: () => void;
}

function formatKeyCombo(event: KeyboardEvent): string | null {
  const ignoreKeys = new Set(["Control", "Meta", "Shift", "Alt"]);
  if (ignoreKeys.has(event.key)) return null;

  const parts: string[] = [];
  if (event.metaKey || event.ctrlKey) parts.push("Mod");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");

  const keyLabel = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  parts.push(keyLabel);
  return parts.join("+");
}

export function AppearanceShortcutsCard({
  bindings,
  highlighted = false,
  onUpdateBinding,
  onResetBindings,
}: AppearanceShortcutsCardProps) {
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [collisionError, setCollisionError] = useState("");

  useEffect(() => {
    if (!capturingId) return;
    const activeTargetId = capturingId;

    function handleKeyDown(event: KeyboardEvent) {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape") {
        setCapturingId(null);
        setCollisionError("");
        return;
      }

      const combo = formatKeyCombo(event);
      if (!combo) return;

      const duplicate = DEFAULT_SHORTCUTS.find(
        (item) =>
          item.id !== activeTargetId &&
          (bindings[item.id] ?? item.defaultKeys).toLowerCase() === combo.toLowerCase()
      );
      if (duplicate) {
        setCollisionError(`"${combo}" is already assigned to "${duplicate.label}".`);
        return;
      }

      setCollisionError("");
      onUpdateBinding(activeTargetId, combo);
      setCapturingId(null);
    }

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [capturingId, bindings, onUpdateBinding]);

  return (
    <SettingCard
      id="setting-appearance-shortcuts"
      title="Keyboard Shortcuts & Cheat-Sheet"
      description="Inspect global navigation chords or customize bindings. Press Escape while recording to cancel."
      highlighted={highlighted}
      headerAction={
        <Button type="button" variant="outline" size="sm" onClick={onResetBindings}>
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset defaults
        </Button>
      }
    >
      {collisionError && (
        <div
          role="alert"
          className="rounded-[6px] border border-status-critical-border bg-status-critical-bg px-3 py-2 text-[12.5px] text-status-critical-fg"
        >
          {collisionError}
        </div>
      )}

      <ul className="divide-y divide-subtle">
        {DEFAULT_SHORTCUTS.map((shortcut) => {
          const currentKeys = bindings[shortcut.id] ?? shortcut.defaultKeys;
          const isCapturing = capturingId === shortcut.id;
          const isCustomized = currentKeys !== shortcut.defaultKeys;

          return (
            <li
              key={shortcut.id}
              className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-medium text-ink-primary">
                    {shortcut.label}
                  </span>
                  <Badge tone="neutral">{shortcut.category}</Badge>
                  {isCustomized && <Badge tone="cobalt">Custom</Badge>}
                </div>
                <p className="text-[12px] text-ink-muted">{shortcut.description}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <kbd
                  className={cn(
                    "px-2.5 py-1 rounded-[4px] border font-mono text-[12px] min-w-[76px] text-center",
                    isCapturing
                      ? "border-focus bg-accent-soft text-accent"
                      : "border-strong bg-code text-ink-primary"
                  )}
                >
                  {isCapturing ? "Press keys…" : currentKeys}
                </kbd>
                <Button
                  type="button"
                  variant={isCapturing ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => {
                    setCollisionError("");
                    setCapturingId(isCapturing ? null : shortcut.id);
                  }}
                >
                  <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                  {isCapturing ? "Cancel" : "Edit"}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </SettingCard>
  );
}
