import type { Metadata } from "next";
import { Noto_Sans_Tamil, Source_Code_Pro, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
  adjustFontFallback: true,
});

const sourceCode = Source_Code_Pro({
  subsets: ["latin"],
  variable: "--font-source-code",
  display: "swap",
  adjustFontFallback: true,
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  variable: "--font-noto-tamil",
  display: "swap",
  adjustFontFallback: true,
});

function resolveMetadataBase(): URL {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || process.env.WEB_URL || "https://audit.yourdomain.com";
  try {
    return new URL(raw);
  } catch {
    return new URL("https://audit.yourdomain.com");
  }
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: "Website Audit — Evidence-Driven Security & Quality Console",
    template: "%s | Website Audit",
  },
  description:
    "Bounded public website auditing and authorized deep verification with deterministic findings, coverage telemetry, and frozen PDF artifacts.",
  applicationName: "Website Audit",
  openGraph: {
    title: "Website Audit — Evidence-Driven Security & Quality Console",
    description:
      "15 audit engines with explicit coverage, verification honesty, and sanitized evidence artifacts.",
    type: "website",
    locale: "en_IN",
    siteName: "Website Audit",
  },
  twitter: {
    card: "summary_large_image",
    title: "Website Audit — Evidence-Driven Security & Quality Console",
    description:
      "Bounded public website auditing and authorized deep verification with honest coverage telemetry.",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark h-full ${sourceSans.variable} ${sourceCode.variable} ${notoTamil.variable}`}
    >
      <body className="min-h-full bg-canvas text-ink-primary font-sans antialiased selection:bg-accent-soft selection:text-ink-primary">
        {children}
      </body>
    </html>
  );
}
