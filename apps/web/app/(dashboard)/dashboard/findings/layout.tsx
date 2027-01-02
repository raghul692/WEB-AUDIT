import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Findings Explorer",
  description: "Triage verified findings, inspect redacted evidence, and dispatch deterministic retests.",
};

export default function FindingsLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
