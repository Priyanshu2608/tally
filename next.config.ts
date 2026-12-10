import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";
import { version } from "./package.json";

// Lets a phone on the same Wi-Fi load the live demo. Development only.
const lan = Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((i) => i.family === "IPv4" && !i.internal).map((i) => i.address);

const policy = ["default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_VERSION: version },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "same-origin" },
      // The development server needs eval and websockets, so the strict policy is for real builds.
      ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: policy }] : []),
    ],
  }],
  // PGlite loads its own WASM files from disk, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  allowedDevOrigins: lan,
  experimental: { serverActions: { bodySizeLimit: "2mb" }, optimizePackageImports: ["@phosphor-icons/react"] },
  devIndicators: false,
};

export default nextConfig;
