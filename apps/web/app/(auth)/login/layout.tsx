import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your Website Audit workspace to inspect verified targets, scan runs, and frozen PDF reports.",
  alternates: { canonical: "/login" },
};

export default function LoginLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
