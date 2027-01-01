import type { NextConfig } from "next";

// Server-only. Read at build time for the rewrite, so set it when building.
const backend = process.env.BACKEND_URL || "http://localhost:4000";
const production = process.env.NODE_ENV === "production";
const google = "https://accounts.google.com/gsi/";
const storage = "https://*.amazonaws.com" + (production ? "" : " http://localhost:* http://127.0.0.1:*");

// Next's inline boot scripts and component styles need inline allowances without per-request nonces.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"} ${google}`,
  `style-src 'self' 'unsafe-inline' ${google}`,
  "font-src 'self' data: blob:",
  `img-src 'self' data: blob: ${storage}`,
  `connect-src 'self' ${google} ${storage}`,
  `frame-src 'self' ${google} ${storage} https://www.youtube-nocookie.com`,
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  turbopack: {
    root: __dirname,
  },
  // Same origin for the browser, so the session cookie is first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${backend}/api/:path*` }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Content-Security-Policy", value: csp },
        ...(production ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    },
    {
      source: "/recover",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    },
    {
      source: "/admin/:path*",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    },
  ],
  experimental: { proxyTimeout: 120_000, viewTransition: true },
};

export default nextConfig;
