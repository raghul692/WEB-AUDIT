import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reports & Share Links",
  description: "Download SHA-256 frozen PDF audit reports and manage guest share links.",
};

export default function ReportsLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
