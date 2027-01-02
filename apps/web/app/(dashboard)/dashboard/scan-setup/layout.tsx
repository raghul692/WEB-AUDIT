import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "New Scan Setup",
  description: "Configure target origin, inspection profile, and crawl bounds for a new audit run.",
};

export default function ScanSetupLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
