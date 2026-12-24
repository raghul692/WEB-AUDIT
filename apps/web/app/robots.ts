import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.WEB_URL ||
    "https://audit.yourdomain.com"
  ).replace(/\/$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/demo", "/pricing", "/privacy", "/terms", "/trust", "/trust/security"],
        disallow: [
          "/dashboard",
          "/mfa",
          "/verify-email",
          "/forgot-password",
          "/invitations",
          "/api",
          "/workspaces",
          "/workspace-suspended",
          "/shared",
          "/auth",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
