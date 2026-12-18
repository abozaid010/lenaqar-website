import nextEnv from "@next/env";
import { buildImageRemotePatterns } from "./src/config/imageHosts.js";

// Ensure .env* are on process.env before any reads (recommended for next.config)
const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server bundle for the Docker image on the Hostinger VPS.
  output: "standalone",
  experimental: {
    serverActions: {
      // Body size limit for server actions (matches max image upload size in src/config/imageUpload.js)
      bodySizeLimit: '10mb',
    },
  },
  // Add better error handling and performance optimizations
  onDemandEntries: {
    // period (in ms) where the server will keep pages in the buffer
    maxInactiveAge: 25 * 1000,
    // number of pages that should be kept simultaneously without being disposed
    pagesBufferLength: 2,
  },
  // Add compression and better caching
  compress: true,
  poweredByHeader: false,
  images: {
    remotePatterns: buildImageRemotePatterns(),
    // Add better error handling for images
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline';",
    // Improve image loading performance
    // Fewer variants per photo = less CPU and disk on the VPS. One modern
    // format, no 2K/4K widths (listing photos never render that wide), cache 31 days.
    minimumCacheTTL: 60*60*24*31,
    formats: ['image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },
  async redirects() {
    return [
      { source: "/allProberties", destination: "/opportunities", permanent: true },
      { source: "/allProberties/:code", destination: "/opportunities/:code", permanent: true },
      {
        source: "/guides/how-to-write-property-request",
        destination: "/guides/buying/how-to-write-property-request",
        permanent: true,
      },
      {
        source: "/guides/resale-vs-new-launch",
        destination: "/guides/buying/resale-vs-new-launch",
        permanent: true,
      },
    ];
  },

  async headers() {
    const securityHeaders = [
      // Prevent the site from being framed by another origin (clickjacking).
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      // Stop browsers from MIME-sniffing the Content-Type.
      { key: "X-Content-Type-Options", value: "nosniff" },
      // Legacy XSS filter — kept for older browser compat.
      { key: "X-XSS-Protection", value: "1; mode=block" },
      // Limit referrer info sent to third parties.
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Disable browser features not used by this app.
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      // Force HTTPS for 2 years once visited (set by server, respected by browser).
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      },
    ];

    return [
      {
        source: "/brand/lenaqar-v1/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/favicon.ico",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
      },
      // Apply security headers to every route.
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // API routes: no caching, no CORS from unknown origins. The buy-request form's
      // public catalogs are left out: their routes set a short private cache, so a
      // buyer who reopens the form does not download ~60 KB again.
      {
        source: "/api/:path((?!locations/catalog$|lenaqar/catalog-projects$|lenaqar/project-names$).*)",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate" },
          { key: "Pragma", value: "no-cache" },
        ],
      },
    ];
  },
};

export default nextConfig;
