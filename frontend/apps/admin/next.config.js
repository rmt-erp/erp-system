/** @type {import('next').NextConfig} */

// ── Build-time env var validation ────────────────────────────────────────────
const REQUIRED_ENV_VARS = ["NEXT_PUBLIC_API_URL"];

if (process.env.NODE_ENV === "production") {
  const missing = REQUIRED_ENV_VARS.filter(
    (v) =>
      !process.env[v] ||
      process.env[v].trim() === "" ||
      process.env[v] === "undefined",
  );

  if (missing.length > 0) {
    throw new Error(
      `[ERP Build Error] Missing required environment variables:\n  ${missing.join(
        "\n  ",
      )}\nAdd them before building.`,
    );
  }
}

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@travel-erp/ui", "@travel-erp/types"],

  // ── Image Configuration ───────────────────────────────────────────────────
  images: {
    remotePatterns: [
      // Local development
      {
        protocol: "http",
        hostname: "localhost",
        pathname: "/**",
      },

      // Production backend (API / image server)
      ...(process.env.NEXT_PUBLIC_API_URL
        ? [
            {
              protocol: "https",
              hostname: new URL(process.env.NEXT_PUBLIC_API_URL).hostname,
              pathname: "/**",
            },
          ]
        : []),
    ],
  },

  // ── Cache Headers ─────────────────────────────────────────────────────────
  async headers() {
    return [
      // {
      //   // Static assets (safe to cache forever)
      //   source: "/_next/static/:path*",
      //   headers: [
      //     {
      //       key: "Cache-Control",
      //       value: "public, max-age=31536000, immutable",
      //     },
      //   ],
      // },
      {
        // HTML pages (never cache)
        source: "/((?!_next/static|_next/image|favicon.ico|api).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },

  // ── API rewrites removed (direct backend usage) ────────────────────────────
};

module.exports = nextConfig;