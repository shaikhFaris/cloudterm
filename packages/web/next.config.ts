import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: '/', destination: '/dashboard', permanent: false },
      { source: '/dashboard/new-labs', destination: '/dashboard', permanent: true },
    ];
  },
  async rewrites() {
    const gatewayUrl = process.env.API_GATEWAY_URL ?? 'http://localhost:3500';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${gatewayUrl.replace(/\/$/, '')}/api/v1/:path*`,
      },
    ];
  },
  /* config options here */
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
