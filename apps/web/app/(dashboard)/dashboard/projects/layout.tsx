import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Projects",
  description: "Isolate target domains, scope rules, and scan history per application boundary.",
};

export default function ProjectsLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
