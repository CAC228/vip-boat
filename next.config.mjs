import { readFileSync } from "node:fs";
const catalog = JSON.parse(readFileSync(new URL("./src/data/imported-catalog.json", import.meta.url), "utf8"));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The catalog metadata is derived locally. Include it in the first HTML head.
  htmlLimitedBots: /.*/,
  output: 'standalone',
  serverExternalPackages: ['ws', 'pg', '@prisma/client', '@prisma/adapter-pg', '@vip-boat/legacy-client', '@prisma/adapter-better-sqlite3', 'better-sqlite3'],
  outputFileTracingIncludes: { '/*': [
    './prisma/migrations/**/*.sql', './node_modules/.prisma/client/**/*',
    './node_modules/@vip-boat/legacy-client/**/*', './node_modules/better-sqlite3/build/Release/*.node',
  ] },
  // Each locale has its own root layout and document language.
  experimental: { globalNotFound: true },
  async rewrites() {
    return [{ source: "/uploads/:file", destination: "/api/media/:file" }];
  },
  async redirects() {
    return catalog.flatMap(card => {
      const destination = "/" + card.section + "/" + card.slug;
      return card.sourcePath === destination ? [] : [{ source: encodeURI(card.sourcePath), destination, permanent: true }];
    });
  },
};

export default nextConfig;
