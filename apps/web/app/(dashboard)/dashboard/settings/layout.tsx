import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Settings",
  description: "Configure account profile, accessibility appearance, AI defaults, notifications, and privacy.",
};

export default function SettingsLayout({ children }: { readonly children: React.ReactNode }) {
  return children;
}
