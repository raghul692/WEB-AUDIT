import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Interactive Audit Sandbox",
  description:
    "Explore sanitized security findings, deterministic remediation diffs, and Not tested coverage telemetry in a read-only demo.",
  alternates: { canonical: "/demo" },
};

export default function DemoLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
