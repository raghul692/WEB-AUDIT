/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    proxyTimeout: 120000,
  },
  async headers() {
    return [
      {
        source: "/dashboard/settings/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
          { key: "Pragma", value: "no-cache" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
          { key: "Pragma", value: "no-cache" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/projects", destination: "/dashboard/projects", permanent: false },
      { source: "/projects/:path*", destination: "/dashboard/projects/:path*", permanent: false },
      { source: "/targets", destination: "/dashboard/targets", permanent: false },
      { source: "/analytics", destination: "/dashboard/analytics", permanent: false },
      { source: "/schedules", destination: "/dashboard/schedules", permanent: false },
      { source: "/scan-setup", destination: "/dashboard/scan-setup", permanent: false },
      { source: "/scans", destination: "/dashboard/scans", permanent: false },
      { source: "/scan/:path*", destination: "/dashboard/scan/:path*", permanent: false },
      { source: "/findings", destination: "/dashboard/findings", permanent: false },
      { source: "/findings/:path*", destination: "/dashboard/findings/:path*", permanent: false },
      { source: "/evidence", destination: "/dashboard/evidence", permanent: false },
      { source: "/reports", destination: "/dashboard/reports", permanent: false },
      { source: "/integrations", destination: "/dashboard/integrations", permanent: false },
      { source: "/ci-gates", destination: "/dashboard/ci-gates", permanent: false },
      { source: "/developer", destination: "/dashboard/developer", permanent: false },
      { source: "/api-playground", destination: "/dashboard/api-playground", permanent: false },
      { source: "/webhooks", destination: "/dashboard/webhooks", permanent: false },
      { source: "/workers", destination: "/dashboard/workers", permanent: false },
      { source: "/audit-logs", destination: "/dashboard/audit-logs", permanent: false },
      { source: "/team", destination: "/dashboard/team", permanent: false },
      { source: "/settings", destination: "/dashboard/settings", permanent: false },
      { source: "/account", destination: "/dashboard/account", permanent: false },
      { source: "/on-call", destination: "/dashboard/on-call", permanent: false },
    ];
  },
};

module.exports = nextConfig;
