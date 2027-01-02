import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.WEB_URL ||
    "https://audit.yourdomain.com"
  ).replace(/\/$/, "");

  const lastModified = new Date("2027-01-02T00:00:00.000Z");

  return [
    { url: `${siteUrl}/`, lastModified, changeFrequency: "weekly", priority: 1.0 },
    { url: `${siteUrl}/demo`, lastModified, changeFrequency: "weekly", priority: 0.9 },
    { url: `${siteUrl}/trust`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/trust/security`, lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/terms`, lastModified, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/login`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${siteUrl}/register`, lastModified, changeFrequency: "monthly", priority: 0.5 },
  ];
}
