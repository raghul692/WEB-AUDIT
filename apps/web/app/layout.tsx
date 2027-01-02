import type { Metadata } from "next";
import localFont from "next/font/local";
import { APPEARANCE_BOOTSTRAP_SCRIPT } from "@/features/settings/appearance-engine";
import "./globals.css";

const bricolage = localFont({
  src: "./fonts/bricolage-grotesque-latin.woff2",
  weight: "500 700",
  variable: "--font-bricolage",
  display: "swap",
});

const ibmPlexSans = localFont({
  src: "./fonts/ibm-plex-sans-latin.woff2",
  weight: "400 700",
  variable: "--font-ibm-sans",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  weight: "400 500",
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const notoTamil = localFont({
  src: "./fonts/noto-sans-tamil.woff2",
  weight: "400 700",
  variable: "--font-noto-tamil",
  display: "swap",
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
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Website Audit — Evidence-Driven Security & Quality Console",
    description:
      "15 audit engine tracks with explicit coverage, verification honesty, and sanitized evidence artifacts.",
    type: "website",
    locale: "en_IN",
    siteName: "Website Audit",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Website Audit" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Website Audit — Evidence-Driven Security & Quality Console",
    description:
      "Bounded public website auditing and authorized deep verification with honest coverage telemetry.",
    images: ["/opengraph-image"],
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
      suppressHydrationWarning
      className={`dark h-full ${bricolage.variable} ${ibmPlexSans.variable} ${jetbrainsMono.variable} ${notoTamil.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className="min-h-full bg-canvas text-ink-primary font-sans antialiased selection:bg-accent-soft selection:text-ink-primary">
        {children}
      </body>
    </html>
  );
}
