import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default [
  { ignores: [".next/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "@next/next/no-img-element": "off",
      "no-restricted-imports": ["error", {
        paths: ["pg", "postgres", "node:sqlite", "better-sqlite3"].map(name => ({
          name, message: "Работайте с базой только через Prisma.",
        })),
      }],
      "no-restricted-properties": ["error", ...["$queryRawUnsafe", "$executeRaw", "$executeRawUnsafe"].map(property => ({
        property, message: "Используйте модели Prisma. Определения представлений храните в миграциях.",
      }))],
    },
  },
];
