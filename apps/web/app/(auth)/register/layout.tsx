import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Workspace",
  description: "Provision an isolated Website Audit workspace for bounded passive security and quality scans.",
  alternates: { canonical: "/register" },
};

export default function RegisterLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
