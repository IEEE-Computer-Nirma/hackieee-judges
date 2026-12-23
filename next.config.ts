import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // It sits on top of the score total.
  devIndicators: false,
  // The in-memory Postgres behind `npm run dev` without keys. Not part of production.
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // YouTube refuses to play embeds that send no referrer at all.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
