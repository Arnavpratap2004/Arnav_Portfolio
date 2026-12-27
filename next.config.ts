import type { NextConfig } from "next";
import withBundleAnalyzer from "@next/bundle-analyzer";

const analyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Deliberately narrow containment policy: Next hydration and the original
  // WebGL/canvas scenes remain functional. This is not a claim of a complete
  // script-src nonce policy, nor is it configured on someone else's host.
  { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self' mailto:" },
];

const nextConfig: NextConfig = {
  // The owner-only static review has its own hosting/access policy and may
  // be embedded by ChatGPT. The actual Next production server gets these
  // headers, without imposing them on exported preview files.
  ...(process.env.NEXT_PUBLIC_PORTFOLIO_PREVIEW !== "1" ? {
    async headers() {
      return [{ source: "/:path*", headers: securityHeaders }];
    },
  } : {}),
  poweredByHeader: false,
  compress: true,

  images: {
    deviceSizes: [390, 640, 768, 1024, 1280, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256],
    // Every actual portfolio image is local, including the inline skill
    // icons. Do not expose an unused external fetch surface to image
    // optimization, and never allow SVG optimization.
    remotePatterns: [],
    dangerouslyAllowSVG: false,
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31536000, // Cache optimized images for 1 year
  },

  experimental: {
    // Keep preview/CI compilation inside the single-machine memory budget.
    cpus: 2,
    optimizePackageImports: ["framer-motion", "@tabler/icons-react"],
  },
};

export default analyzer(nextConfig);
