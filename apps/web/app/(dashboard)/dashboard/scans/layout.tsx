import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Scan History",
  description: "Monitor live scan pipelines, engine coverage, and posture scores across runs.",
};

export default function ScansLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
