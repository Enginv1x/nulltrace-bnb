import type { NextConfig } from "next";

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  // BSC RPC hosts are omitted on purpose: mixFetch never uses connect-src, so a
  // direct browser fetch to those hosts is blocked. Same-origin /api/clearnet-rpc
  // is the documented benchmark baseline. ipify is allowed only for the source-IP proof.
  "connect-src 'self' https://validator.nymtech.net https://api.ipify.org http://127.0.0.1:8545 http://localhost:8545 wss:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["@nymproject/mix-fetch", "@nymproject/mix-tunnel"],
  webpack: (config, { isServer }) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };
    config.resolve.alias = {
      ...config.resolve.alias,
      "@react-native-async-storage/async-storage": false,
      "pino-pretty": false,
    };

    // mix-tunnel's browser bundle is ~18 MB of inlined worker+wasm. Minifying that
    // single base64 line is the usual Next.js OOM. Leave the Nym chunk unminified.
    if (!isServer && Array.isArray(config.optimization?.minimizer)) {
      for (const minimizer of config.optimization.minimizer) {
        if (minimizer && typeof minimizer === "object" && "options" in minimizer) {
          const options = (minimizer as { options?: { exclude?: unknown } }).options ?? {};
          options.exclude = [/mix-tunnel/, /nymproject/, /mix-fetch/];
          (minimizer as { options: typeof options }).options = options;
        }
      }
    }

    return config;
  },
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon.svg" }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
