/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    proxyTimeout: 120000,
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
      { source: "/billing", destination: "/dashboard/billing", permanent: false },
      { source: "/on-call", destination: "/dashboard/on-call", permanent: false },
    ];
  },
};

module.exports = nextConfig;
