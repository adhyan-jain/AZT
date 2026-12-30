import type { NextConfig } from "next";

// Server-only. Read at build time for the rewrite, so set it when building.
const backend = process.env.BACKEND_URL || "http://localhost:4000";

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  // Same origin for the browser, so the session cookie is first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${backend}/api/:path*` }],
  experimental: { proxyTimeout: 120_000 },
};

export default nextConfig;
