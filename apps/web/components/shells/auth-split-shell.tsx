import React from "react";
import Link from "next/link";
import { CheckCircle2, FileLock2, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";

export interface AuthSplitShellProps {
  readonly children: React.ReactNode;
  readonly previewTitle?: string;
  readonly previewBadge?: string;
  readonly previewContent?: React.ReactNode;
}

const CAPABILITY_PROOF = [
  {
    icon: ShieldCheck,
    title: "Bounded, non-destructive checks",
    detail: "Every audit honors explicit rate ceilings, path scope rules, and verified domain ownership for deep inspection.",
  },
  {
    icon: FileLock2,
    title: "Redacted evidence by default",
    detail: "Cookies, authorization headers, and sensitive tokens are masked before artifacts are stored or exported.",
  },
  {
    icon: CheckCircle2,
    title: "Honest coverage separation",
    detail: "Unrun or blocked checks stay marked Not tested and are never folded into a passing posture score.",
  },
];

export function AuthSplitShell({
  children,
  previewTitle = "Website Audit",
  previewBadge = "Deterministic engine",
  previewContent,
}: AuthSplitShellProps) {
  return (
    <div className="min-h-[100dvh] bg-canvas text-ink-primary grid grid-cols-1 lg:grid-cols-[46fr_54fr]">
      <main className="px-5 py-6 sm:px-12 sm:py-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-subtle">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 min-h-[36px] text-[14.5px] font-semibold text-ink-primary w-fit rounded-[6px]"
        >
          <BrandMark size={24} />
          <span>Website Audit</span>
        </Link>

        <div className="w-full max-w-[400px] mx-auto my-8 space-y-5">{children}</div>

        <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-ink-muted">
          <Link href="/terms" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
            Terms
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/privacy" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
            Privacy
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/trust" className="min-h-[28px] inline-flex items-center hover:text-ink-primary transition-colors duration-quick">
            Trust Center
          </Link>
        </div>
      </main>

      <aside
        aria-label="Platform capabilities overview"
        className="hidden lg:flex bg-rail p-12 items-center justify-center"
      >
        <div className="w-full max-w-[500px] space-y-7">
          <div className="space-y-2.5">
            <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] bg-accent-soft border border-accent-border text-[11.5px] font-medium text-accent">
              {previewBadge}
            </span>
            <h2 className="text-[24px] font-semibold text-ink-primary tracking-[-0.02em] leading-tight">
              Audit web applications with reproducible proof, not guesswork.
            </h2>
            <p className="text-[14px] text-ink-secondary leading-relaxed">
              {previewTitle} records what ran, what was skipped, and the exact redacted headers and
              configurations behind every finding.
            </p>
          </div>

          {previewContent || (
            <div className="space-y-4 border-t border-subtle pt-6">
              {CAPABILITY_PROOF.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <span className="w-8 h-8 rounded-[6px] bg-sheet border border-subtle flex items-center justify-center text-accent shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-ink-primary">
                        {item.title}
                      </div>
                      <p className="text-[13px] text-ink-secondary mt-0.5 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-[8px] bg-code border border-subtle px-4 py-3 flex items-center justify-between gap-3 text-[12px]">
            <span className="text-ink-secondary">Sample report format</span>
            <span className="font-mono text-ink-muted">Posture Index · Check Coverage · SHA-256</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
