/**
 * Next.js configuration for the Mnalesh web app.
 * Product images come from the API's storage driver (local /uploads or Supabase Storage) and are
 * rendered with plain lazy-loaded <img> tags (components/product/product-image.tsx), so no remote
 * image allow-list is needed here.
 */

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The E2E suite builds into its own folder so it never clobbers a dev/production build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  transpilePackages: ["@mnalesh/validators"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
