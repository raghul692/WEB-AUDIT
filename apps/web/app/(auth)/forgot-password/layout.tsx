import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Password Recovery",
  description: "Request a single-use password reset link or set a new workspace credential.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
