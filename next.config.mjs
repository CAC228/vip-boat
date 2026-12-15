import { readFileSync } from "node:fs";

const redirects = JSON.parse(readFileSync(new URL("./src/data/redirects.json", import.meta.url), "utf8"));

const nextConfig = {
  reactStrictMode: true,
  htmlLimitedBots: /.*/,
  output: 'standalone',
  serverExternalPackages: ['ws', '@prisma/client', '@prisma/adapter-pg'],
  outputFileTracingIncludes: { '/*': ['./node_modules/.prisma/client/**/*'] },
  experimental: { globalNotFound: true },
  async rewrites() {
    return [{ source: "/uploads/:file", destination: "/api/media/:file" }];
  },
  async redirects() {
    return redirects;
  },
};

export default nextConfig;
