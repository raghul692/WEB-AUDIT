"use client";

import React from "react";
import { Check, Circle } from "lucide-react";

export interface PasswordStrengthMeterProps {
  readonly password: string;
}

interface PasswordEvaluation {
  readonly score: number;
  readonly label: string;
  readonly labelClass: string;
  readonly activeBarClass: string;
  readonly checks: ReadonlyArray<{ id: string; label: string; met: boolean }>;
}

const STRENGTH_LABELS: ReadonlyArray<{ label: string; labelClass: string; barClass: string }> = [
  { label: "Too short", labelClass: "text-ink-muted", barClass: "bg-strong" },
  { label: "Weak passphrase", labelClass: "text-status-critical-fg", barClass: "bg-status-critical-fg" },
  { label: "Fair passphrase", labelClass: "text-status-medium-fg", barClass: "bg-status-medium-fg" },
  { label: "Good passphrase", labelClass: "text-accent", barClass: "bg-accent" },
  { label: "Strong passphrase", labelClass: "text-status-verified-fg", barClass: "bg-status-verified-fg" },
];

export function evaluatePasswordStrength(password: string): PasswordEvaluation {
  const hasMin8 = password.length >= 8;
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumberOrSymbol = /[\d\W_]/.test(password);
  const hasRecommended12 = password.length >= 12;

  const checks = [
    { id: "len8", label: "8+ chars", met: hasMin8 },
    { id: "case", label: "Upper & lower", met: hasMixedCase },
    { id: "num", label: "Number / symbol", met: hasNumberOrSymbol },
    { id: "len12", label: "12+ recommended", met: hasRecommended12 },
  ];

  const metCount = password.length === 0 ? 0 : checks.filter((c) => c.met).length;
  const spec = STRENGTH_LABELS[Math.min(metCount, STRENGTH_LABELS.length - 1)];

  return {
    score: metCount,
    label: spec.label,
    labelClass: spec.labelClass,
    activeBarClass: spec.barClass,
    checks,
  };
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  const evalResult = evaluatePasswordStrength(password);

  return (
    <div aria-label="Password strength" className="space-y-2 pt-0.5">
      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <span className="text-ink-muted">Passphrase strength</span>
        <span className={`font-medium tabular-nums ${evalResult.labelClass}`}>
          {password.length === 0 ? "Minimum 8 characters" : evalResult.label}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((slot) => (
          <div
            key={slot}
            className={`h-1 rounded-full transition-colors duration-quick ${
              slot <= evalResult.score ? evalResult.activeBarClass : "bg-elevated"
            }`}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        {evalResult.checks.map((item) => (
          <span
            key={item.id}
            className={`inline-flex items-center gap-1 ${
              item.met ? "text-status-verified-fg" : "text-ink-muted"
            }`}
          >
            {item.met ? (
              <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="w-2.5 h-2.5 shrink-0 opacity-60" aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
