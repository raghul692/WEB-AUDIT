import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Targets & Verification",
  description: "Manage target origins and exact-host DNS TXT or HTTP verification proofs.",
};

export default function TargetsLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
