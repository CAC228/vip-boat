import { resolve } from "node:path";
import { readFileSync } from "node:fs";

const redirects = JSON.parse(readFileSync(new URL("./src/data/redirects.json", import.meta.url), "utf8"));

const nextConfig = {
  reactStrictMode: true,
  htmlLimitedBots: /.*/,
  output: 'standalone',
  serverExternalPackages: ['ws', '@prisma/client', '@prisma/adapter-pg'],
  outputFileTracingIncludes: { '/*': ['./node_modules/.prisma/client/**/*'] },
  experimental: { globalNotFound: true },
  webpack(config) {
    // В админке встраиваем только нужные скрипты с проверкой SHA-256 в CSP.
    config.module.rules.push({
      include: resolve(import.meta.dirname, "src/app/admin/client"),
      test: /\.browser\.js$/,
      type: "asset/source",
    });
    return config;
  },
  async rewrites() {
    return [{ source: "/uploads/:file", destination: "/api/media/:file" }];
  },
  async redirects() {
    return redirects;
  },
};

export default nextConfig;
